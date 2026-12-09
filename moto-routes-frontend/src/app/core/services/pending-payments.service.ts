import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { BookingsService } from './bookings.service';
import { PendingPaymentsStore } from '../stores/pending-payments.store';
import { AuthStore } from '../../auth/auth.store';

/**
 * Carga los pagos pendientes al iniciar sesión y los vacía al cerrarla (como el carrito).
 * Se recarga tras confirmar un pedido o pagarlo (CheckoutService) y al ver "Mis reservas".
 */
@Injectable({ providedIn: 'root' })
export class PendingPaymentsService {
  private readonly bookingsService = inject(BookingsService);
  private readonly store = inject(PendingPaymentsStore);
  private readonly auth = inject(AuthStore);
  private readonly userId = computed(() => this.auth.user()?._id ?? null);

  constructor() {
    effect(() => {
      const userId = this.userId();
      untracked(() => {
        this.store.clear();
        if (userId) void this.load();
      });
    });
  }

  async load(): Promise<void> {
    if (!this.auth.isAuthenticated()) return;
    try {
      const response = await this.bookingsService.getMine();
      this.store.setFromBookings(response.data);
    } catch {
      // El errorInterceptor ya avisa; la campana se queda como estaba.
    }
  }
}
