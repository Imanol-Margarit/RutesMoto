import { Component, OnInit, inject } from '@angular/core';
import { CartService } from '../../../../core/services/cart.service';
import { CartStore } from '../../../../core/stores/cart.store';
import { AlertService } from '../../../../core/services/alert.service';
import { CartItemCard, CartItemChange } from '../../components/cart-item/cart-item';
import { CartSummary } from '../../components/cart-summary/cart-summary';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { SkeletonLoader } from '../../../../shared/components/skeleton-loader/skeleton-loader';

/** /shop/cart: carrito del usuario logueado (protegida con authGuard). */
@Component({
  selector: 'app-shop-cart',
  imports: [CartItemCard, CartSummary, EmptyState, SkeletonLoader],
  template: `
    <section class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <p class="page-eyebrow">Tu cuenta</p>
      <h1 class="mb-6 text-3xl font-bold tracking-tight text-slate-900">
        Mi carrito
        @if (store.count() > 0) { <span class="text-lg font-medium text-slate-400">({{ store.count() }} plazas)</span> }
      </h1>

      @if (store.loading() && !store.loaded()) {
        <app-skeleton-loader />
      } @else if (store.isEmpty()) {
        <app-empty-state heading="Tu carrito está vacío"
                         message="Elige una ruta y añade la salida que más te guste."
                         actionLabel="Ver rutas" actionLink="/shop/rutas" />
      } @else {
        <div class="grid gap-8 lg:grid-cols-[1fr_320px]">
          <div class="space-y-4">
            @for (item of store.items(); track item._id) {
              <app-cart-item [item]="item" [busy]="store.busyId() === item._id || store.busyId() === 'all'"
                             (change)="onChange($event)" (remove)="onRemove($event)" />
            }
          </div>
          <app-cart-summary [summary]="store.summary()!" [busy]="store.busyId() === 'all'" (clear)="onClear()" />
        </div>
      }
    </section>
  `
})
export class ShopCart implements OnInit {
  readonly store = inject(CartStore);
  private readonly cartService = inject(CartService);
  private readonly alert = inject(AlertService);

  ngOnInit(): void {
    // Siempre fresco al entrar: las plazas libres o los precios pueden haber cambiado.
    void this.cartService.load();
  }

  async onChange({ itemId, ...changes }: CartItemChange): Promise<void> {
    try {
      await this.cartService.update(itemId, changes);
    } catch {
      // El errorInterceptor ya avisa (p. ej. "Solo quedan 2 plazas").
    }
  }

  async onRemove(itemId: string): Promise<void> {
    try {
      await this.cartService.remove(itemId);
    } catch {
      // El errorInterceptor ya avisa.
    }
  }

  async onClear(): Promise<void> {
    const result = await this.alert.confirm('¿Vaciar el carrito?', 'Se quitarán todas las salidas.', 'Vaciar');
    if (!result.isConfirmed) return;
    try {
      await this.cartService.clearAll();
      void this.alert.toast('Carrito vaciado');
    } catch {
      // El errorInterceptor ya avisa.
    }
  }
}
