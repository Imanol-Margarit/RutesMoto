export type PaymentMethod = 'card';
export type OrderStatus = 'pending' | 'paid' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card: 'Tarjeta'
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pendiente',
  paid: 'Pagado',
  cancelled: 'Cancelado'
};

/** Línea del pedido: precio guardado en el momento de la compra y su reserva (ticket). */
export interface OrderItem {
  _id: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  bookingCode: string | null;
  bookingStatus: string | null;
  departure: { _id: string; startDatetime: string; endDatetime: string };
  route: { _id: string; title: string; slug: string };
}

export interface Payment {
  _id: string;
  amount: number;
  method: PaymentMethod;
  provider: string;
  transactionRef: string | null;
  status: PaymentStatus;
  paidAt: string | null;
}

/** Pedido: respuesta de POST /checkout ('pending') y de POST /payments/:id/confirm ('paid'). */
export interface Order {
  _id: string;
  orderNumber: string;
  status: OrderStatus;
  totalAmount: number;
  currency: string;
  createdAt: string;
  /** Plazo para pagar (null si ya no hay reservas pendientes de pago). */
  expiresAt: string | null;
  payment: Payment | null;
  items: OrderItem[];
}

/** Respuesta de POST /payments/:orderId/intent. */
export interface PaymentIntentResult {
  /** null si el pedido ya estaba pagado. */
  clientSecret: string | null;
  /** Estado del PaymentIntent en Stripe (succeeded, requires_payment_method, processing...). */
  intentStatus: string;
  order: Order;
}

export interface CheckoutInput {
  paymentMethod: PaymentMethod;
}
