import { withRetryTransaction } from "../config/db.js";
import { departureRepository } from "../repositories/departure.repository.js";
import { orderRepository } from "../repositories/order.repository.js";
import { bookingRepository } from "../repositories/booking.repository.js";
import { AppError } from "../utils/app-error.js";
import { buildPaymentRef } from "../utils/code.util.js";
import { randomUUID } from "node:crypto";
import { STRIPE_CURRENCY, stripeService, toCents } from "./stripe.service.js";

/*
 * Pago y caducidad de un pedido pendiente. Orden de bloqueo en todos los flujos:
 * pedido (FOR UPDATE) -> salidas (UPDATE atómico, ordenadas por id). Así el pago y la
 * caducidad del mismo pedido nunca se pisan.
 *
 * Stripe es SOLO la pasarela de cobro (PaymentIntents); el backend decide los estados:
 *  - createIntent(): un único PaymentIntent por pedido (se reutiliza si ya existe).
 *  - confirmWithStripe(): consulta Stripe y, solo si el cobro es 'succeeded', llama a confirm().
 *  - confirm(): la lógica de negocio de siempre (pedido/pago 'paid', plazas vendidas, reservas
 *    'confirmed'). El futuro webhook llamará a confirmWithStripe(orderId) sin userId.
 * Si Stripe cobra un pedido que ya no se puede confirmar (caducado), se devuelve el importe.
 */

const PAYMENT_EXPIRED = "El plazo de pago ha caducado y las plazas se han liberado. Vuelve a añadirlas al carrito";

/** Error de "el pedido ya no se puede pagar" (caducado o cancelado): si Stripe cobró, hay que devolver. */
function notPayableError(message) {
  const error = new AppError(message, 409);
  error.reason = "not_payable";
  return error;
}

/** El PaymentIntent tiene que ser el de este pedido, con su importe y moneda. */
function assertIntentMatches(intent, payment) {
  if (
    intent.amount !== toCents(payment.totalAmount) ||
    intent.currency !== STRIPE_CURRENCY ||
    intent.metadata?.order_id !== String(payment.orderId) ||
    intent.metadata?.user_id !== String(payment.userId)
  ) {
    throw new AppError("El pago de Stripe no corresponde a este pedido", 409);
  }
}

/** Datos del pago de Stripe del pedido, comprobando que el pago coincide con el pedido. */
async function loadStripePayment(orderId, userId) {
  const payment = await orderRepository.findStripePayment(orderId, userId);
  if (!payment) throw new AppError("Pedido no encontrado", 404);
  if (!payment.paymentId) throw new AppError("El pedido no tiene ningún pago", 409);
  if (toCents(payment.amount) !== toCents(payment.totalAmount)) {
    throw new AppError("El importe del pago no coincide con el del pedido", 409);
  }
  return payment;
}

/** Stripe cobró pero el pedido ya no se puede confirmar: devolución automática (idempotente). */
async function refundCharged(orderId, paymentIntentId) {
  await stripeService.refundPaymentIntent(paymentIntentId);
  await orderRepository.markRefunded(orderId, paymentIntentId, "Cobro recibido con el pedido caducado: importe devuelto");
}

/**
 * Caduca un pedido ya bloqueado: reservas 'expired', pedido 'cancelled', pago 'failed'
 * y libera las plazas apartadas. Debe ejecutarse dentro de una transacción.
 */
async function expireLockedOrder(orderId, client) {
  const bookings = await bookingRepository.findByOrder(orderId, "pending_payment", client);
  for (const booking of bookings) {
    await departureRepository.releaseSeats(booking.departureId, booking.quantity, client);
  }
  await bookingRepository.updateStatusByOrder(orderId, "pending_payment", "expired", client);
  await orderRepository.updateStatus(orderId, "cancelled", client);
  await orderRepository.failPendingPayments(orderId, client);
}

export const paymentService = {
  /**
   * Confirma el pago de un pedido pendiente (idempotente):
   * payment 'paid' -> order 'paid' -> plazas apartadas pasan a vendidas (y 'full' si se llena)
   * -> bookings 'confirmed'. Si ya estaba pagado, devuelve el pedido sin repetir nada.
   * userId: null cuando lo llame el webhook (no hay sesión).
   */
  async confirm(orderId, { userId = null, transactionRef = null } = {}) {
    const result = await withRetryTransaction(async (client) => {
      const order = await orderRepository.lockById(orderId, { userId }, client);
      if (!order) throw new AppError("Pedido no encontrado", 404);

      // Idempotencia: pagar dos veces el mismo pedido no cambia nada.
      if (order.status === "paid") return { alreadyPaid: true };
      if (order.status === "cancelled") {
        throw notPayableError("El pedido está cancelado: el plazo de pago ha caducado");
      }

      const bookings = await bookingRepository.findByOrder(orderId, "pending_payment", client);

      // Plazo vencido (la tarea de caducidad aún no había pasado): se caduca aquí y se avisa.
      if (bookings.length === 0 || bookings.some((booking) => booking.expired)) {
        await expireLockedOrder(orderId, client);
        return { expired: true };
      }

      const payment = await orderRepository.lockPendingPayment(orderId, client);
      if (!payment) throw new AppError("El pedido no tiene ningún pago pendiente", 409);

      await orderRepository.updatePaymentStatus(
        payment._id,
        "paid",
        { transactionRef: transactionRef ?? buildPaymentRef() },
        client
      );
      await orderRepository.updateStatus(orderId, "paid", client);

      for (const booking of bookings) {
        const ok = await departureRepository.confirmSeats(booking.departureId, booking.quantity, client);
        // Las plazas estaban apartadas para este pedido: solo falla si la salida se ha borrado.
        // Es "no se puede pagar": si Stripe ya cobró, confirmWithStripe devuelve el importe.
        if (!ok) throw notPayableError("La salida de una de las reservas ya no está disponible");
      }
      await bookingRepository.updateStatusByOrder(orderId, "pending_payment", "confirmed", client);

      return { paid: true };
    });

    // Se lanza fuera para que la caducidad sí quede guardada (COMMIT) antes de avisar.
    if (result.expired) throw notPayableError(PAYMENT_EXPIRED);

    return {
      alreadyPaid: Boolean(result.alreadyPaid),
      order: await orderRepository.findByIdForUser(orderId, userId)
    };
  },

  /**
   * POST /payments/:id/intent. Devuelve el clientSecret del ÚNICO PaymentIntent del pedido:
   * si ya existe se reutiliza; si no, se crea con la clave de idempotencia guardada en el pago.
   * No bloquea el pedido mientras habla con Stripe: lo protegen la clave de idempotencia
   * (Stripe devuelve el mismo intent) y el enlace atómico (solo si el pago no tenía otro).
   */
  async createIntent(orderId, userId) {
    const payment = await loadStripePayment(orderId, userId);

    if (payment.orderStatus === "paid") {
      // Ya pagado (p. ej. recarga tras pagar): el frontend irá directo a la confirmación.
      return { clientSecret: null, intentStatus: "succeeded", order: await orderRepository.findByIdForUser(orderId, userId) };
    }
    if (payment.orderStatus !== "pending" || payment.paymentStatus !== "pending") {
      throw new AppError("Este pedido ya no se puede pagar (caducado o cancelado)", 409);
    }
    if (payment.expired) throw new AppError(PAYMENT_EXPIRED, 409);

    let intent;
    if (payment.stripePaymentIntentId) {
      intent = await stripeService.retrievePaymentIntent(payment.stripePaymentIntentId);
      assertIntentMatches(intent, payment);
      if (intent.status === "canceled") {
        throw new AppError("Este intento de pago se canceló y no se puede reutilizar", 409);
      }
    } else {
      const idempotencyKey = await orderRepository.assignIdempotencyKey(payment.paymentId, randomUUID());
      if (!idempotencyKey) throw new AppError("No se pudo preparar el pago. Inténtalo de nuevo", 409);

      intent = await stripeService.createPaymentIntent({
        amountCents: toCents(payment.totalAmount),
        orderId: payment.orderId,
        userId: payment.userId,
        idempotencyKey
      });
      assertIntentMatches(intent, payment);

      const linked = await orderRepository.linkPaymentIntent(payment.paymentId, intent.id);
      if (!linked) throw new AppError("El pago ya estaba enlazado a otro intento de Stripe", 409);
    }

    if (!intent.client_secret) throw new AppError("Stripe no devolvió los datos del pago", 502);

    return {
      clientSecret: intent.client_secret,
      intentStatus: intent.status,
      order: await orderRepository.findByIdForUser(orderId, userId)
    };
  },

  /**
   * POST /payments/:id/confirm. Consulta el PaymentIntent en Stripe y SOLO si el cobro es
   * 'succeeded' ejecuta confirm() (lógica de siempre, transaccional e idempotente).
   * Si el pedido ya no se puede confirmar (caducó mientras se pagaba), devuelve el importe.
   */
  async confirmWithStripe(orderId, userId = null) {
    const payment = await loadStripePayment(orderId, userId);

    // Idempotencia: ya pagado -> misma respuesta, sin volver a consultar Stripe.
    if (payment.orderStatus === "paid") return this.confirm(orderId, { userId });

    if (!payment.stripePaymentIntentId) {
      throw new AppError("Todavía no se ha iniciado el pago de este pedido", 409);
    }

    const intent = await stripeService.retrievePaymentIntent(payment.stripePaymentIntentId);
    assertIntentMatches(intent, payment);

    if (intent.status !== "succeeded") {
      if (intent.status === "processing") {
        throw new AppError("Stripe aún está procesando el pago. Inténtalo en unos segundos", 409);
      }
      if (intent.status === "canceled") {
        throw new AppError("El pago se ha cancelado", 409);
      }
      // requires_payment_method / requires_action...: rechazado, cancelado por el usuario o sin terminar.
      throw new AppError(
        intent.last_payment_error?.message ?? "El pago no se ha completado. Revisa la tarjeta e inténtalo de nuevo",
        402
      );
    }

    try {
      return await this.confirm(orderId, { userId, transactionRef: intent.id });
    } catch (error) {
      if (error.reason !== "not_payable") throw error;
      await refundCharged(orderId, intent.id);
      throw new AppError(`${PAYMENT_EXPIRED}. Te hemos devuelto el importe cobrado`, 409);
    }
  },

  /**
   * Tarea periódica: caduca los pedidos con reservas 'pending_payment' vencidas.
   * Cada pedido en su propia transacción; SKIP LOCKED salta los que se estén pagando ahora mismo.
   * Después del COMMIT, cancela su PaymentIntent en Stripe (o lo devuelve si justo se cobró).
   */
  async expirePending() {
    const orderIds = await orderRepository.findExpiredPendingIds();
    let expired = 0;

    for (const orderId of orderIds) {
      const result = await withRetryTransaction(async (client) => {
        const order = await orderRepository.lockById(orderId, { skipLocked: true }, client);
        if (!order || order.status !== "pending") return null;
        await expireLockedOrder(orderId, client);
        return { paymentIntentId: await orderRepository.findPaymentIntentId(orderId, client) };
      });
      if (!result) continue;
      expired++;

      if (result.paymentIntentId) {
        try {
          const action = await stripeService.cancelOrRefund(result.paymentIntentId);
          if (action === "refunded") {
            await orderRepository.markRefunded(orderId, result.paymentIntentId, "Cobro recibido con el pedido caducado: importe devuelto");
          }
        } catch (error) {
          // La caducidad ya está guardada; Stripe se reintentará si el usuario intenta confirmar.
          console.error(`No se pudo cancelar el PaymentIntent del pedido ${orderId}:`, error.message);
        }
      }
    }

    return expired;
  }
};

/** Caduca los pagos pendientes vencidos al arrancar y después cada minuto. */
export function schedulePaymentExpiration() {
  let running = false; // si una pasada tarda (Stripe lento), no se solapa con la siguiente
  const run = () => {
    if (running) return;
    running = true;
    paymentService
      .expirePending()
      .then((count) => {
        if (count > 0) console.log(`Pedidos caducados por falta de pago: ${count}`);
      })
      .catch((error) => console.error("No se pudieron caducar los pagos pendientes:", error.message))
      .finally(() => {
        running = false;
      });
  };

  void run();
  setInterval(run, 60 * 1000).unref();
}
