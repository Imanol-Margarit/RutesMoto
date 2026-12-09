import { withRetryTransaction } from "../config/db.js";
import { cartRepository } from "../repositories/cart.repository.js";
import { departureRepository } from "../repositories/departure.repository.js";
import { orderRepository } from "../repositories/order.repository.js";
import { bookingRepository } from "../repositories/booking.repository.js";
import { AppError } from "../utils/app-error.js";
import { buildBookingCode, buildOrderNumber } from "../utils/code.util.js";

/*
 * Checkout: convierte el carrito activo del usuario en un pedido PENDIENTE DE PAGO.
 * Todo en UNA transacción (con reintentos si PostgreSQL da un error transitorio):
 *   1. carrito activo con la versión que ve el cliente (If-Match)
 *   2. por cada línea, apartar plazas de forma ATÓMICA (reserved_participants += quantity)
 *   3. order 'pending' -> order_items -> payment 'pending' -> bookings 'pending_payment' (con expires_at)
 *   4. carrito 'converted'
 * Si una línea no tiene plazas, se deshace todo (no queda nada apartado).
 * El pago se confirma después con paymentService.confirm; si no llega a tiempo, caduca.
 *
 * Usuario activo: lo garantiza authenticate. Cantidad válida: Zod (1-20) y CHECK de la BD.
 * Idempotencia: Idempotency-Key + uq_orders_cart (un pedido por carrito).
 */

const round2 = (value) => Math.round(value * 100) / 100;

const plazas = (n) => `${n} ${n === 1 ? "plaza" : "plazas"}`;

const VERSION_CONFLICT = "Tu carrito ha cambiado (quizá desde otra pestaña). Revísalo e inténtalo de nuevo";

// Minutos para pagar antes de que caduque la reserva y se liberen las plazas.
export const PAYMENT_HOLD_MINUTES = Number(process.env.PAYMENT_HOLD_MINUTES) || 15;

// Importe mínimo que Stripe acepta en euros.
export const MIN_ORDER_AMOUNT = 0.5;

/** Aparta las plazas de una línea o lanza un error que explica por qué no se pudo. */
async function reserveLine(line, client) {
  const departure = await departureRepository.reserveSeats(line.departureId, line.quantity, client);
  if (departure) return departure;

  // La comprobación ya fue atómica; esta lectura solo sirve para dar un mensaje claro.
  const info = await departureRepository.findSeatsInfo(line.departureId, client);
  if (!info || !info.bookable) {
    throw new AppError(`La salida de "${line.routeTitle}" ya no está disponible. Quítala del carrito`, 409);
  }
  throw new AppError(
    info.seatsLeft <= 0
      ? `La salida de "${line.routeTitle}" ya no tiene plazas libres`
      : `Solo quedan ${plazas(info.seatsLeft)} en la salida de "${line.routeTitle}"`,
    409
  );
}

export const checkoutService = {
  async checkout(userId, { paymentMethod }, expectedVersion) {
    return withRetryTransaction(async (client) => {
      // 1) Carrito activo, bloqueado y con la versión que está viendo el cliente (orden: carrito -> salidas).
      const cart = await cartRepository.findActiveByUser(userId, client);
      if (!cart) throw new AppError("Tu carrito está vacío", 400);

      const version = await cartRepository.bumpVersion(cart._id, expectedVersion, client);
      if (version === null) throw new AppError(VERSION_CONFLICT, 409);

      const lines = await cartRepository.findItems(cart._id, client);
      if (lines.length === 0) throw new AppError("Tu carrito está vacío", 400);

      // 2) Apartar plazas. Siempre en el mismo orden (por id de salida) para evitar deadlocks.
      lines.sort((a, b) => (a.departureId < b.departureId ? -1 : a.departureId > b.departureId ? 1 : 0));

      const items = [];
      for (const line of lines) {
        const departure = await reserveLine(line, client);
        // Precio leído en la misma sentencia que apartó las plazas.
        items.push({
          departureId: line.departureId,
          quantity: line.quantity,
          unitPrice: departure.price,
          subtotal: round2(departure.price * line.quantity)
        });
      }
      const totalAmount = round2(items.reduce((sum, item) => sum + item.subtotal, 0));

      // Stripe no cobra menos de 0,50 €: se rechaza aquí, y el ROLLBACK devuelve las plazas apartadas.
      if (totalAmount < MIN_ORDER_AMOUNT) {
        throw new AppError(`El importe mínimo del pedido es ${MIN_ORDER_AMOUNT.toFixed(2).replace(".", ",")} €`, 422);
      }

      // 3) Pedido pendiente y sus líneas (con el precio de este momento).
      const order = await orderRepository.create(
        { orderNumber: buildOrderNumber(), userId, cartId: cart._id, totalAmount },
        client
      );

      const orderItems = [];
      for (const item of items) {
        const created = await orderRepository.addItem({ orderId: order._id, ...item }, client);
        orderItems.push({ ...item, _id: created._id });
      }

      // Pago pendiente. El PaymentIntent de Stripe se crea después, en POST /payments/:id/intent.
      await orderRepository.createPayment(
        { orderId: order._id, amount: totalAmount, method: paymentMethod, provider: "stripe", transactionRef: null, status: "pending" },
        client
      );

      // Una reserva (ticket) por línea, pendiente de pago y con plazo.
      const expiresAt = new Date(Date.now() + PAYMENT_HOLD_MINUTES * 60 * 1000);
      for (const item of orderItems) {
        await bookingRepository.create(
          {
            bookingCode: buildBookingCode(),
            orderId: order._id,
            orderItemId: item._id,
            userId,
            departureId: item.departureId,
            quantity: item.quantity,
            amount: item.subtotal,
            status: "pending_payment",
            expiresAt
          },
          client
        );
      }

      // 4) El carrito queda convertido; el próximo POST /cart/items creará uno nuevo.
      await cartRepository.markConverted(cart._id, client);

      return orderRepository.findByIdForUser(order._id, userId, client);
    });
  }
};
