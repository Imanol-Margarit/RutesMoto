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

// ── Panel de pedidos (GET /orders, GET /orders/:id) ─────────────────────────

export const ORDER_STATUS_CLASSES: Record<OrderStatus, string> = {
  pending: 'bg-amber-100 text-amber-800',
  paid: 'bg-teal-100 text-teal-800',
  cancelled: 'bg-rose-100 text-rose-700'
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: 'Pendiente',
  paid: 'Pagado',
  failed: 'Fallido',
  refunded: 'Devuelto'
};

export const PAYMENT_STATUS_CLASSES: Record<PaymentStatus, string> = {
  pending: 'bg-amber-100 text-amber-800',
  paid: 'bg-teal-100 text-teal-800',
  failed: 'bg-slate-200 text-slate-600',
  refunded: 'bg-sky-100 text-sky-800'
};

/** Línea del pedido en el panel: con el SKU de la salida y la caducidad de su reserva. */
export interface PanelOrderItem extends Omit<OrderItem, 'departure'> {
  expiresAt: string | null;
  departure: { _id: string; sku: string; startDatetime: string; endDatetime: string };
}

/** Pago en el panel: con los datos de Stripe. */
export interface PanelPayment extends Payment {
  currency: string;
  stripePaymentIntentId: string | null;
  errorMessage: string | null;
}

/**
 * Pedido del panel. Un host solo recibe las líneas de sus rutas: itemsTotal suma esas líneas;
 * totalAmount es el total del pedido completo.
 */
export interface PanelOrder {
  _id: string;
  orderNumber: string;
  status: OrderStatus;
  totalAmount: number;
  itemsTotal: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  user: { _id: string; firstName: string; lastName: string; email: string };
  payment: PanelPayment | null;
  items: PanelOrderItem[];
}
