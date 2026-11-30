import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CartService } from '../../../core/services/cart.service';
import { CartStore } from '../../../core/stores/cart.store';

/**
 * Icono del carrito para el header con el número total de plazas.
 * Inyecta CartService para que arranque su efecto (cargar al iniciar sesión, vaciar al cerrarla).
 * Ponerlo solo cuando hay sesión.
 */
@Component({
  selector: 'app-cart-icon',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <a routerLink="/shop/cart" routerLinkActive="!bg-white"
       class="relative grid h-9 w-9 place-items-center rounded-full text-slate-700 transition hover:bg-white/80"
       [attr.aria-label]="'Mi carrito (' + store.count() + ')'" title="Mi carrito">
      <svg viewBox="0 0 24 24" class="h-5 w-5" [class.text-teal-700]="store.count() > 0" fill="none"
           stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2" />
        <circle cx="10" cy="20" r="1.3" />
        <circle cx="17" cy="20" r="1.3" />
      </svg>
      @if (store.count() > 0) {
        <span class="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-teal-700 px-1 text-[10px] font-bold text-white">
          {{ store.count() > 99 ? '99+' : store.count() }}
        </span>
      }
    </a>
  `
})
export class CartIcon {
  readonly store = inject(CartStore);

  constructor() {
    inject(CartService); // arranca la carga automática del carrito
  }
}
