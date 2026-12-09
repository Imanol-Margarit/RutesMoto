import Stripe from "stripe";
import { AppError } from "../utils/app-error.js";

/*
 * Capa fina sobre la API de Stripe (PaymentIntents). Solo habla con Stripe: no conoce
 * pedidos, reservas ni plazas, y nunca decide estados de negocio (eso es de payment.service).
 */

export const STRIPE_CURRENCY = "eur";

// Estados de un PaymentIntent que todavía se pueden cancelar.
const CANCELABLE = new Set(["requires_payment_method", "requires_confirmation", "requires_action", "requires_capture"]);

let client = null;

function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new AppError("Los pagos con Stripe no están configurados en el servidor", 503);
  }
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
}

/** Errores de Stripe (red, clave, límite...) -> 502 con un mensaje claro. */
async function call(operation) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error("Error de Stripe:", error?.type ?? "", error?.message);
    throw new AppError("No se pudo contactar con la pasarela de pago. Inténtalo de nuevo", 502);
  }
}

/** Importe en céntimos (entero). Lanza si no es válido para cobrar. */
export function toCents(amount) {
  const cents = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new AppError("El importe del pedido no es válido para pagar", 422);
  }
  return cents;
}

export const stripeService = {
  /**
   * Crea el PaymentIntent del pedido. idempotencyKey: la guardada en payments; si la petición
   * se repite (doble clic, reintento), Stripe devuelve el MISMO PaymentIntent.
   */
  createPaymentIntent({ amountCents, orderId, userId, idempotencyKey }) {
    return call(() =>
      stripe().paymentIntents.create(
        {
          amount: amountCents,
          currency: STRIPE_CURRENCY,
          // Sin payment_method_types: en las versiones actuales de la API los métodos de pago
          // se eligen en el panel de Stripe (Settings -> Payment methods), y el Payment Element
          // muestra los que estén activos. Los que redirigen vuelven a /shop/checkout?order=<id>.
          metadata: { order_id: String(orderId), user_id: String(userId) }
        },
        { idempotencyKey }
      )
    );
  },

  retrievePaymentIntent(paymentIntentId) {
    return call(() => stripe().paymentIntents.retrieve(paymentIntentId));
  },

  /** Devuelve el importe de un PaymentIntent cobrado (idempotente: una sola devolución por intent). */
  refundPaymentIntent(paymentIntentId) {
    return call(() =>
      stripe().refunds.create(
        { payment_intent: paymentIntentId, reason: "requested_by_customer" },
        { idempotencyKey: `refund_${paymentIntentId}` }
      )
    );
  },

  /**
   * Pedido caducado: si el PaymentIntent aún se puede cancelar, se cancela (ya no se podrá pagar).
   * Si justo se había cobrado, se devuelve. Devuelve lo que se hizo: 'canceled', 'refunded' o 'none'.
   */
  async cancelOrRefund(paymentIntentId) {
    const intent = await this.retrievePaymentIntent(paymentIntentId);
    if (CANCELABLE.has(intent.status)) {
      await call(() =>
        stripe().paymentIntents.cancel(paymentIntentId, {}, { idempotencyKey: `cancel_${paymentIntentId}` })
      );
      return "canceled";
    }
    if (intent.status === "succeeded") {
      await this.refundPaymentIntent(paymentIntentId);
      return "refunded";
    }
    return "none";
  }
};
