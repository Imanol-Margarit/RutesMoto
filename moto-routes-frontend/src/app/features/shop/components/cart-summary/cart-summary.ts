import { Component, input, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CartSummary as CartSummaryData } from '../../../../core/models/cart.model';

/** Resumen del carrito: totales que calcula el backend, vaciar e ir al checkout. */
@Component({
  selector: 'app-cart-summary',
  imports: [DecimalPipe, RouterLink],
  template: `
    @let s = summary();
    <aside class="card sticky top-24 space-y-4">
      <h2 class="text-lg font-semibold text-slate-900">Resumen</h2>

      <dl class="space-y-2 text-sm">
        <div class="flex justify-between">
          <dt class="text-slate-500">Salidas</dt>
          <dd class="font-medium text-slate-900">{{ s.lines }}</dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-slate-500">Plazas</dt>
          <dd class="font-medium text-slate-900">{{ s.totalItems }}</dd>
        </div>
        @if (s.unavailableItems > 0) {
          <div class="flex justify-between text-rose-600">
            <dt>No disponibles</dt>
            <dd class="font-medium">{{ s.unavailableItems }}</dd>
          </div>
        }
        <div class="flex justify-between border-t border-slate-100 pt-3 text-base">
          <dt class="font-semibold text-slate-900">Total</dt>
          <dd class="font-bold text-slate-900">{{ s.total | number: '1.2-2' }} {{ s.currency === 'EUR' ? '€' : s.currency }}</dd>
        </div>
      </dl>

      @if (s.unavailableItems > 0) {
        <button type="button" class="btn-primary w-full" disabled>Finalizar compra</button>
        <p class="text-center text-xs text-rose-600">Quita las salidas no disponibles para continuar.</p>
      } @else {
        <a routerLink="/shop/checkout" class="btn-primary block w-full text-center"
           [class.pointer-events-none]="busy()" [class.opacity-50]="busy()">Finalizar compra</a>
      }

      <button type="button" class="w-full text-sm font-medium text-rose-600 hover:text-rose-700 disabled:opacity-50"
              [disabled]="busy()" (click)="clear.emit()">
        {{ busy() ? 'Vaciando…' : 'Vaciar carrito' }}
      </button>
    </aside>
  `
})
export class CartSummary {
  readonly summary = input.required<CartSummaryData>();
  readonly busy = input(false);
  readonly clear = output<void>();
}
