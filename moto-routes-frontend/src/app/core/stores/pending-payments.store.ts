import { Injectable, computed, signal } from '@angular/core';
import { Booking } from '../models/booking.model';

/** Pedido pendiente de pago (agrupa sus reservas: un pago las cubre todas). */
export interface PendingOrder {
  orderId: string;
  orderNumber: string;
  expiresAt: string;
  amount: number;
}

/**
 * Pedidos del usuario pendientes de pago (signals), para la campana del header y el aviso del perfil.
 * Se rellena con las reservas de GET /bookings/me. Los que van caducando se quitan solos
 * (reloj cada 30 s); quien decide de verdad si caducó es el backend.
 */
@Injectable({ providedIn: 'root' })
export class PendingPaymentsStore {
  private readonly _orders = signal<PendingOrder[]>([]);
  private readonly _now = signal(Date.now());

  /** Pedidos pendientes cuyo plazo aún no ha vencido, el que caduca antes primero. */
  readonly orders = computed(() =>
    this._orders()
      .filter((order) => new Date(order.expiresAt).getTime() > this._now())
      .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))
  );
  /** Número que pinta el badge de la campana. */
  readonly count = computed(() => this.orders().length);
  /** Plazo más cercano (o null). */
  readonly nextExpiresAt = computed(() => this.orders()[0]?.expiresAt ?? null);

  constructor() {
    setInterval(() => this._now.set(Date.now()), 30 * 1000);
  }

  /** Agrupa por pedido las reservas 'pending_payment' con plazo. */
  setFromBookings(bookings: Booking[]): void {
    const byOrder = new Map<string, PendingOrder>();
    for (const booking of bookings) {
      if (booking.status !== 'pending_payment' || !booking.expiresAt) continue;
      const current = byOrder.get(booking.order._id);
      if (current) {
        current.amount += booking.amount;
        if (booking.expiresAt < current.expiresAt) current.expiresAt = booking.expiresAt;
      } else {
        byOrder.set(booking.order._id, {
          orderId: booking.order._id,
          orderNumber: booking.order.orderNumber,
          expiresAt: booking.expiresAt,
          amount: booking.amount
        });
      }
    }
    this._now.set(Date.now());
    this._orders.set([...byOrder.values()]);
  }

  clear(): void {
    this._orders.set([]);
  }
}
