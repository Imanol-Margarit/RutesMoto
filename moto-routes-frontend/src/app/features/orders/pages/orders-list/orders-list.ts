import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AdminFilterBar, AdminFilterField } from '../../../../shared/components/admin-filter-bar/admin-filter-bar';
import { compactParams, readParams } from '../../../../core/utils/list-query';
import { OrdersService } from '../../../../core/services/orders.service';
import {
  ORDER_STATUS_CLASSES,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_CLASSES,
  PAYMENT_STATUS_LABELS,
  PanelOrder
} from '../../../../core/models/order.model';
import { BOOKING_STATUS_CLASSES, BOOKING_STATUS_LABELS, BookingStatus } from '../../../../core/models/booking.model';
import { AuthStore } from '../../../../auth/auth.store';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { SkeletonLoader } from '../../../../shared/components/skeleton-loader/skeleton-loader';

const FILTER_KEYS = ['search', 'status'];

/** /orders (panel admin/host): pedidos de la tienda con su pago y sus líneas. Solo lectura. */
@Component({
  selector: 'app-orders-list',
  imports: [DatePipe, DecimalPipe, RouterLink, AdminFilterBar, EmptyState, ErrorState, SkeletonLoader],
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <h1 class="page-title">Pedidos</h1>
          <p class="page-subtitle">
            @if (isHost()) {
              Pedidos con reservas de tus rutas. Solo ves las líneas que son tuyas.
            } @else {
              Pedidos realizados por los clientes en la tienda, con su pago y sus reservas.
            }
          </p>
        </div>
        @if (!loading() && !error()) {
          <div class="card flex gap-6 !px-4 !py-3 text-sm">
            <div><span class="block text-xs text-slate-400">Pedidos</span><span class="font-semibold text-slate-900">{{ orders().length }}</span></div>
            <div><span class="block text-xs text-slate-400">Pagados</span><span class="font-semibold text-slate-900">{{ paidCount() }}</span></div>
            <div>
              <span class="block text-xs text-slate-400">{{ isHost() ? 'Tus ingresos' : 'Ingresos' }}</span>
              <span class="font-semibold text-slate-900">{{ paidAmount() | number: '1.2-2' }} €</span>
            </div>
          </div>
        }
      </header>

      <app-admin-filter-bar [fields]="filterFields" [values]="filters()" (valuesChange)="onFiltersChange($event)" />

      @if (loading()) {
        <app-skeleton-loader [rows]="6" />
      } @else if (error(); as message) {
        <app-error-state [message]="message" (retry)="load()" />
      } @else if (orders().length === 0) {
        <app-empty-state heading="No hay pedidos" message="Cuando un cliente confirme una compra, el pedido aparecerá aquí." />
      } @else {
        <div class="card-flush overflow-x-auto">
          <table class="data-table">
            <thead>
              <tr>
                <th class="w-8 px-4 py-3"></th>
                <th class="px-4 py-3 font-medium">Pedido</th>
                <th class="px-4 py-3 font-medium">Cliente</th>
                <th class="px-4 py-3 font-medium">Líneas</th>
                <th class="px-4 py-3 font-medium">{{ isHost() ? 'Tu parte' : 'Total' }}</th>
                <th class="px-4 py-3 font-medium">Pedido</th>
                <th class="px-4 py-3 font-medium">Pago</th>
                <th class="px-4 py-3 font-medium">Fecha</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @for (order of orders(); track order._id) {
                @let open = expanded() === order._id;
                <tr class="cursor-pointer hover:bg-slate-50" (click)="toggle(order._id)">
                  <td class="px-4 py-3 text-slate-400">
                    <svg class="h-4 w-4 transition-transform" [class.rotate-90]="open" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                      <path fill-rule="evenodd" d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.17 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z" clip-rule="evenodd" />
                    </svg>
                  </td>
                  <td class="px-4 py-3 font-mono text-xs font-semibold">{{ order.orderNumber }}</td>
                  <td class="px-4 py-3">
                    {{ order.user.firstName }} {{ order.user.lastName }}
                    <span class="block text-xs text-slate-400">{{ order.user.email }}</span>
                  </td>
                  <td class="px-4 py-3">{{ order.items.length }}</td>
                  <td class="px-4 py-3 font-medium">
                    {{ (isHost() ? order.itemsTotal : order.totalAmount) | number: '1.2-2' }} €
                    @if (isHost() && order.itemsTotal !== order.totalAmount) {
                      <span class="block text-xs font-normal text-slate-400">de {{ order.totalAmount | number: '1.2-2' }} €</span>
                    }
                  </td>
                  <td class="px-4 py-3">
                    <span class="rounded-full px-2.5 py-1 text-xs font-medium" [class]="orderStatusClasses[order.status]">{{ orderStatusLabels[order.status] }}</span>
                  </td>
                  <td class="px-4 py-3">
                    @if (order.payment; as payment) {
                      <span class="rounded-full px-2.5 py-1 text-xs font-medium" [class]="paymentStatusClasses[payment.status]">{{ paymentStatusLabels[payment.status] }}</span>
                    } @else {
                      <span class="text-xs text-slate-400">Sin pago</span>
                    }
                  </td>
                  <td class="px-4 py-3">{{ order.createdAt | date: 'd/MM/y HH:mm' }}</td>
                </tr>

                @if (open) {
                  <tr class="bg-slate-50/70">
                    <td></td>
                    <td colspan="7" class="px-4 py-4">
                      <div class="grid gap-4 lg:grid-cols-[1fr_320px]">
                        <!-- Líneas con su reserva -->
                        <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                          <table class="w-full text-left text-sm">
                            <thead class="text-xs text-slate-500">
                              <tr>
                                <th class="px-3 py-2 font-medium">Ruta</th>
                                <th class="px-3 py-2 font-medium">Salida</th>
                                <th class="px-3 py-2 font-medium">Plazas</th>
                                <th class="px-3 py-2 font-medium">Precio</th>
                                <th class="px-3 py-2 font-medium">Subtotal</th>
                                <th class="px-3 py-2 font-medium">Reserva</th>
                              </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                              @for (item of order.items; track item._id) {
                                <tr>
                                  <td class="px-3 py-2 font-medium">
                                    <a [routerLink]="['/shop/rutas', item.route.slug]" class="hover:text-teal-700">{{ item.route.title }}</a>
                                  </td>
                                  <td class="px-3 py-2">
                                    {{ item.departure.startDatetime | date: 'd/MM/y HH:mm' }}
                                    <span class="block text-xs text-slate-400">{{ item.departure.sku }}</span>
                                  </td>
                                  <td class="px-3 py-2">{{ item.quantity }}</td>
                                  <td class="px-3 py-2">{{ item.unitPrice | number: '1.2-2' }} €</td>
                                  <td class="px-3 py-2">{{ item.subtotal | number: '1.2-2' }} €</td>
                                  <td class="px-3 py-2">
                                    @if (item.bookingCode) {
                                      <span class="block font-mono text-xs font-semibold">{{ item.bookingCode }}</span>
                                    }
                                    @if (asBookingStatus(item.bookingStatus); as status) {
                                      <span class="mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium" [class]="bookingStatusClasses[status]">{{ bookingStatusLabels[status] }}</span>
                                      @if (status === 'pending_payment' && item.expiresAt) {
                                        <span class="block text-xs text-slate-400">Caduca {{ item.expiresAt | date: 'HH:mm' }}</span>
                                      }
                                    }
                                  </td>
                                </tr>
                              }
                            </tbody>
                          </table>
                        </div>

                        <!-- Pago -->
                        <div class="rounded-xl border border-slate-200 bg-white p-4 text-sm">
                          <h3 class="mb-3 font-semibold text-slate-900">Pago</h3>
                          @if (order.payment; as payment) {
                            <dl class="space-y-2">
                              <div class="flex justify-between gap-3"><dt class="text-slate-500">Importe</dt><dd class="font-medium">{{ payment.amount | number: '1.2-2' }} {{ payment.currency }}</dd></div>
                              <div class="flex justify-between gap-3"><dt class="text-slate-500">Método</dt><dd>{{ paymentMethodLabels[payment.method] ?? payment.method }} · {{ payment.provider }}</dd></div>
                              <div class="flex justify-between gap-3"><dt class="text-slate-500">Estado</dt><dd>{{ paymentStatusLabels[payment.status] }}</dd></div>
                              @if (payment.paidAt) {
                                <div class="flex justify-between gap-3"><dt class="text-slate-500">Pagado el</dt><dd>{{ payment.paidAt | date: 'd/MM/y HH:mm' }}</dd></div>
                              }
                              @if (payment.stripePaymentIntentId) {
                                <div><dt class="text-slate-500">PaymentIntent</dt><dd class="break-all font-mono text-xs">{{ payment.stripePaymentIntentId }}</dd></div>
                              }
                              @if (payment.errorMessage) {
                                <div class="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{{ payment.errorMessage }}</div>
                              }
                            </dl>
                          } @else {
                            <p class="text-slate-400">Este pedido no tiene pago registrado.</p>
                          }
                        </div>
                      </div>
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `
})
export class OrdersList implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly ordersService = inject(OrdersService);
  private readonly auth = inject(AuthStore);
  private readonly querySub: Subscription;

  readonly orderStatusLabels = ORDER_STATUS_LABELS;
  readonly orderStatusClasses = ORDER_STATUS_CLASSES;
  readonly paymentStatusLabels = PAYMENT_STATUS_LABELS;
  readonly paymentStatusClasses = PAYMENT_STATUS_CLASSES;
  readonly paymentMethodLabels: Record<string, string> = PAYMENT_METHOD_LABELS;
  readonly bookingStatusLabels = BOOKING_STATUS_LABELS;
  readonly bookingStatusClasses = BOOKING_STATUS_CLASSES;
  readonly filterFields: AdminFilterField[] = [
    {
      key: 'status',
      label: 'Estado',
      type: 'select',
      options: Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => ({ value, label }))
    }
  ];

  readonly isHost = computed(() => this.auth.role() === 'host');
  readonly filters = signal<Record<string, string>>({});
  readonly orders = signal<PanelOrder[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly expanded = signal<string | null>(null);

  // Solo cuentan los pedidos pagados. Para un host, solo la parte de sus rutas.
  private readonly paid = computed(() => this.orders().filter((order) => order.status === 'paid'));
  readonly paidCount = computed(() => this.paid().length);
  readonly paidAmount = computed(() =>
    this.paid().reduce((sum, order) => sum + (this.isHost() ? order.itemsTotal : order.totalAmount), 0)
  );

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

  toggle(orderId: string): void {
    this.expanded.update((current) => (current === orderId ? null : orderId));
  }

  /** bookingStatus llega como texto: solo se pinta si es un estado conocido. */
  asBookingStatus(status: string | null): BookingStatus | null {
    return status && status in BOOKING_STATUS_LABELS ? (status as BookingStatus) : null;
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const response = await this.ordersService.getAll(compactParams(this.filters()));
      this.orders.set(response.data);
    } catch {
      this.error.set('No se pudieron cargar los pedidos');
    } finally {
      this.loading.set(false);
    }
  }
}
