// Tabla: orders. Un pedido por carrito convertido (user_id -> userId, cart_id -> cartId).
export const orderModel = {
  table: "orders",
  columns: {
    id: "id",
    orderNumber: "order_number",
    userId: "user_id",
    cartId: "cart_id",
    totalAmount: "total_amount",
    currency: "currency",
    status: "status"
  }
};

// Tabla: order_items. Cada línea del carrito con el precio del momento de la compra.
export const orderItemModel = {
  table: "order_items",
  columns: {
    id: "id",
    orderId: "order_id",
    departureId: "departure_id",
    quantity: "quantity",
    unitPrice: "unit_price",
    subtotal: "subtotal"
  }
};

// Tabla: payments. Pago de un pedido (de momento simulado).
export const paymentModel = {
  table: "payments",
  columns: {
    id: "id",
    orderId: "order_id",
    amount: "amount",
    currency: "currency",
    method: "method",
    provider: "provider",
    transactionRef: "transaction_ref",
    stripePaymentIntentId: "stripe_payment_intent_id",
    idempotencyKey: "idempotency_key",
    errorMessage: "error_message",
    status: "status",
    paidAt: "paid_at"
  }
};
