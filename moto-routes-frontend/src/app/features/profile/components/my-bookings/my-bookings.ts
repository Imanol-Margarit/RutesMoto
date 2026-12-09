import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PendingPaymentsStore } from '../../../../core/stores/pending-payments.store';
import { BookingsService } from '../../../../core/services/bookings.service';
import { Booking, BOOKING_STATUS_CLASSES, BOOKING_STATUS_LABELS } from '../../../../core/models/booking.model';

/** "Mis reservas" del perfil: los tickets de cada compra. Las pendientes de pago llevan al checkout para pagarlas. */
@Component({
  selector: 'app-my-bookings',
  imports: [RouterLink, DatePipe, DecimalPipe],
  template: `
    <div id="reservas" class="card">
      <h2 class="mb-4 text-lg font-semibold text-slate-900">Mis reservas</h2>

      @if (pending.count() > 0) {
        <div class="mb-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <svg viewBox="0 0 24 24" class="mt-0.5 h-5 w-5 shrink-0" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round">
            <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
          <p>
            Tienes <strong>{{ pending.count() }} {{ pending.count() === 1 ? 'pago pendiente' : 'pagos pendientes' }}</strong>.
            Paga antes de las <strong>{{ pending.nextExpiresAt() | date: 'HH:mm' }}</strong> o se liberarán las plazas.
          </p>
        </div>
      }

      @if (loading()) {
        <p class="text-sm text-slate-500">Cargando reservas...</p>
      } @else if (bookings().length === 0) {
        <p class="text-sm text-slate-500">
          Todavía no tienes reservas.
          <a routerLink="/shop/rutas" class="font-medium text-teal-700 hover:text-teal-800">Descubre las rutas</a>
        </p>
      } @else {
        <ul class="divide-y divide-slate-100">
          @for (booking of bookings(); track booking._id) {
            <li class="flex flex-wrap items-center gap-4 py-4">
              @if (booking.route.image) {
                <img [src]="booking.route.image.url" [alt]="booking.route.image.alt ?? ''" class="h-16 w-24 rounded-lg object-cover" />
              }
              <div class="min-w-0 flex-1">
                <a [routerLink]="['/shop/rutas', booking.route.slug]" class="font-medium text-slate-900 hover:text-teal-700">{{ booking.route.title }}</a>
                <p class="text-sm text-slate-500">
                  {{ booking.departure.startDatetime | date: 'EEEE d MMM y, HH:mm' }} · {{ booking.quantity }} {{ booking.quantity === 1 ? 'plaza' : 'plazas' }}
                </p>
                <p class="text-xs text-slate-400">Pedido {{ booking.order.orderNumber }} · {{ booking.createdAt | date: 'd/MM/y' }}</p>
              </div>
              <div class="text-right">
                <span class="block rounded-lg bg-teal-50 px-3 py-1 font-mono text-sm font-semibold text-teal-800">{{ booking.bookingCode }}</span>
                <span class="mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium" [class]="statusClasses[booking.status]">
                  {{ statusLabels[booking.status] }}
                </span>
                <span class="ml-1 text-xs text-slate-500">{{ booking.amount | number: '1.2-2' }} €</span>
                @if (booking.status === 'pending_payment' && booking.expiresAt) {
                  <span class="mt-1 block text-xs text-amber-700">Paga antes de las {{ booking.expiresAt | date: 'HH:mm' }}</span>
                  <!-- El pago con tarjeta (Stripe) se hace en el checkout, que reanuda el pedido -->
                  <a routerLink="/shop/checkout" [queryParams]="{ order: booking.order._id }"
                     class="btn-primary mt-2 inline-block !px-3 !py-1 text-xs">Pagar pedido</a>
                }
              </div>
            </li>
          }
        </ul>
      }
    </div>
  `
})
export class MyBookings implements OnInit {
  private readonly bookingsService = inject(BookingsService);

  private readonly route = inject(ActivatedRoute);
  readonly pending = inject(PendingPaymentsStore);

  readonly statusLabels = BOOKING_STATUS_LABELS;
  readonly statusClasses = BOOKING_STATUS_CLASSES;
  readonly loading = signal(true);
  readonly bookings = signal<Booking[]>([]);

  constructor() {
    // Pulsar la campana estando ya en el perfil no recrea el componente: se escucha el #fragmento.
    this.route.fragment.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.loading()) this.scrollToFragment();
    });
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const response = await this.bookingsService.getMine();
      this.bookings.set(response.data);
      // Misma respuesta para la campana del header (sin pedirla otra vez).
      this.pending.setFromBookings(response.data);
    } catch {
      // El interceptor de errores ya muestra el motivo.
    } finally {
      this.loading.set(false);
      this.scrollToFragment();
    }
  }

  /** Desde la campana se llega con #reservas: baja hasta la lista cuando ya está pintada. */
  private scrollToFragment(): void {
    if (this.route.snapshot.fragment !== 'reservas') return;
    setTimeout(() => document.getElementById('reservas')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
}
