import { OrderStatus } from './order.model';

export type BookingStatus = 'pending_payment' | 'confirmed' | 'expired' | 'cancelled' | 'completed';

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending_payment: 'Pendiente de pago',
  confirmed: 'Confirmada',
  expired: 'Caducada',
  cancelled: 'Cancelada',
  completed: 'Realizada'
};

/** Clases del badge de estado. */
export const BOOKING_STATUS_CLASSES: Record<BookingStatus, string> = {
  pending_payment: 'bg-amber-100 text-amber-800',
  confirmed: 'bg-teal-100 text-teal-800',
  expired: 'bg-slate-200 text-slate-600',
  cancelled: 'bg-rose-100 text-rose-700',
  completed: 'bg-slate-100 text-slate-700'
};

/** Reserva (ticket) generada en el checkout: una por cada línea del pedido. */
export interface Booking {
  _id: string;
  bookingCode: string;
  quantity: number;
  amount: number;
  status: BookingStatus;
  /** Plazo para pagar una reserva 'pending_payment'. */
  expiresAt: string | null;
  createdAt: string;
  order: { _id: string; orderNumber: string; status: OrderStatus };
  departure: { _id: string; sku: string; startDatetime: string; endDatetime: string };
  route: { _id: string; title: string; slug: string; image: { url: string; alt: string | null } | null };
  user: { _id: string; firstName: string; lastName: string; email: string };
}
