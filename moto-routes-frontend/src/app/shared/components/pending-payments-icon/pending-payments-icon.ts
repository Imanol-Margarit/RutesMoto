import { Component, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PendingPaymentsService } from '../../../core/services/pending-payments.service';
import { PendingPaymentsStore } from '../../../core/stores/pending-payments.store';

/**
 * Campana del header con el número de pedidos pendientes de pago. Solo se ve si hay alguno.
 * Lleva a "Mis reservas" del perfil, donde se pueden pagar. Ponerlo solo cuando hay sesión.
 */
@Component({
  selector: 'app-pending-payments-icon',
  imports: [RouterLink, DatePipe],
  template: `
    @if (store.count() > 0) {
      <a routerLink="/profile" fragment="reservas"
         class="relative grid h-9 w-9 place-items-center rounded-full text-amber-600 transition hover:bg-white/80"
         [attr.aria-label]="'Pagos pendientes (' + store.count() + ')'"
         [title]="'Tienes ' + store.count() + (store.count() === 1 ? ' pago pendiente' : ' pagos pendientes') + '. Paga antes de las ' + (store.nextExpiresAt() | date: 'HH:mm')">
        <svg viewBox="0 0 24 24" class="h-5 w-5 animate-pulse" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        <span class="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
          {{ store.count() > 9 ? '9+' : store.count() }}
        </span>
      </a>
    }
  `
})
export class PendingPaymentsIcon {
  readonly store = inject(PendingPaymentsStore);

  constructor() {
    inject(PendingPaymentsService); // arranca la carga automática al iniciar sesión
  }
}
