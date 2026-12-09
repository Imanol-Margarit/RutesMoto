import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AdminFilterBar, AdminFilterField } from '../../../../shared/components/admin-filter-bar/admin-filter-bar';
import { compactParams, readParams } from '../../../../core/utils/list-query';
import { BookingsService } from '../../../../core/services/bookings.service';
import { Booking, BOOKING_STATUS_CLASSES, BOOKING_STATUS_LABELS } from '../../../../core/models/booking.model';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { SkeletonLoader } from '../../../../shared/components/skeleton-loader/skeleton-loader';

const FILTER_KEYS = ['search', 'status'];

/** /bookings (panel admin/host): reservas realizadas en la tienda. Solo lectura en esta fase. */
@Component({
  selector: 'app-bookings-list',
  imports: [DatePipe, DecimalPipe, RouterLink, AdminFilterBar, EmptyState, ErrorState, SkeletonLoader],
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <h1 class="page-title">Reservas</h1>
          <p class="page-subtitle">Reservas realizadas por los clientes en la tienda.</p>
        </div>
        @if (!loading() && !error()) {
          <div class="card flex gap-6 !px-4 !py-3 text-sm">
            <div><span class="block text-xs text-slate-400">Reservas</span><span class="font-semibold text-slate-900">{{ bookings().length }}</span></div>
            <div><span class="block text-xs text-slate-400">Plazas confirmadas</span><span class="font-semibold text-slate-900">{{ totalSeats() }}</span></div>
            <div><span class="block text-xs text-slate-400">Importe confirmado</span><span class="font-semibold text-slate-900">{{ totalAmount() | number: '1.2-2' }} €</span></div>
          </div>
        }
      </header>

      <app-admin-filter-bar [fields]="filterFields" [values]="filters()" (valuesChange)="onFiltersChange($event)" />

      @if (loading()) {
        <app-skeleton-loader [rows]="6" />
      } @else if (error(); as message) {
        <app-error-state [message]="message" (retry)="load()" />
      } @else if (bookings().length === 0) {
        <app-empty-state heading="No hay reservas" message="Cuando un cliente finalice una compra, sus reservas aparecerán aquí." />
      } @else {
        <div class="card-flush overflow-x-auto">
          <table class="data-table">
            <thead>
              <tr>
                <th class="px-4 py-3 font-medium">Localizador</th>
                <th class="px-4 py-3 font-medium">Cliente</th>
                <th class="px-4 py-3 font-medium">Ruta</th>
                <th class="px-4 py-3 font-medium">Salida</th>
                <th class="px-4 py-3 font-medium">Plazas</th>
                <th class="px-4 py-3 font-medium">Importe</th>
                <th class="px-4 py-3 font-medium">Pedido</th>
                <th class="px-4 py-3 font-medium">Estado</th>
                <th class="px-4 py-3 font-medium">Fecha</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @for (booking of bookings(); track booking._id) {
                <tr>
                  <td class="px-4 py-3 font-mono font-semibold">{{ booking.bookingCode }}</td>
                  <td class="px-4 py-3">
                    {{ booking.user.firstName }} {{ booking.user.lastName }}
                    <span class="block text-xs text-slate-400">{{ booking.user.email }}</span>
                  </td>
                  <td class="px-4 py-3 font-medium">
                    <a [routerLink]="['/shop/rutas', booking.route.slug]" class="hover:text-teal-700">{{ booking.route.title }}</a>
                  </td>
                  <td class="px-4 py-3">
                    {{ booking.departure.startDatetime | date: 'd/MM/y HH:mm' }}
                    <span class="block text-xs text-slate-400">{{ booking.departure.sku }}</span>
                  </td>
                  <td class="px-4 py-3">{{ booking.quantity }}</td>
                  <td class="px-4 py-3">{{ booking.amount | number: '1.2-2' }} €</td>
                  <td class="px-4 py-3 text-xs">{{ booking.order.orderNumber }}</td>
                  <td class="px-4 py-3">
                    <span class="rounded-full px-2.5 py-1 text-xs font-medium" [class]="statusClasses[booking.status]">{{ statusLabels[booking.status] }}</span>
                    @if (booking.status === 'pending_payment' && booking.expiresAt) {
                      <span class="mt-1 block text-xs text-slate-400">Caduca {{ booking.expiresAt | date: 'HH:mm' }}</span>
                    }
                  </td>
                  <td class="px-4 py-3">{{ booking.createdAt | date: 'd/MM/y HH:mm' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `
})
export class BookingsList implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly bookingsService = inject(BookingsService);
  private readonly querySub: Subscription;

  readonly statusLabels = BOOKING_STATUS_LABELS;
  readonly statusClasses = BOOKING_STATUS_CLASSES;
  readonly filterFields: AdminFilterField[] = [
    {
      key: 'status',
      label: 'Estado',
      type: 'select',
      options: Object.entries(BOOKING_STATUS_LABELS).map(([value, label]) => ({ value, label }))
    }
  ];

  readonly filters = signal<Record<string, string>>({});
  readonly bookings = signal<Booking[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  // Solo cuentan las reservas pagadas (confirmadas o ya realizadas).
  private readonly paid = computed(() => this.bookings().filter((b) => b.status === 'confirmed' || b.status === 'completed'));
  readonly totalSeats = computed(() => this.paid().reduce((sum, b) => sum + b.quantity, 0));
  readonly totalAmount = computed(() => this.paid().reduce((sum, b) => sum + b.amount, 0));

  constructor() {
    this.querySub = this.route.queryParamMap.subscribe((params) => {
      this.filters.set(readParams(params, FILTER_KEYS));
      void this.load();
    });
  }

  ngOnDestroy(): void {
    this.querySub.unsubscribe();
  }

  onFiltersChange(values: Record<string, string>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: compactParams(values) });
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const response = await this.bookingsService.getAll(compactParams(this.filters()));
      this.bookings.set(response.data);
    } catch {
      this.error.set('No se pudieron cargar las reservas');
    } finally {
      this.loading.set(false);
    }
  }
}
