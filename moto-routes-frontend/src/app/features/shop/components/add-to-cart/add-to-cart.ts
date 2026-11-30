import { Component, computed, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '../../../../auth/auth.store';
import { CartService } from '../../../../core/services/cart.service';
import { CartStore } from '../../../../core/stores/cart.store';
import { AlertService } from '../../../../core/services/alert.service';

/**
 * Selector de plazas + botón "Añadir al carrito" para una salida concreta (detalle de la ruta).
 * Sin sesión, lleva a /login y vuelve a la página actual.
 */
@Component({
  selector: 'app-add-to-cart',
  imports: [RouterLink],
  template: `
    <div class="flex flex-wrap items-center gap-2">
      <label class="sr-only" [attr.for]="'qty-' + departureId()">Plazas</label>
      <select [id]="'qty-' + departureId()" class="input !w-auto !py-1.5 text-sm" [value]="quantity()"
              (change)="setQuantity(+$any($event.target).value)" [disabled]="busy()">
        @for (n of options(); track n) {
          <option [value]="n">{{ n }} {{ n === 1 ? 'plaza' : 'plazas' }}</option>
        }
      </select>
      <button type="button" class="btn-primary flex-1 !py-1.5 text-sm disabled:opacity-60" [disabled]="busy()" (click)="add()">
        {{ busy() ? 'Añadiendo…' : 'Añadir al carrito' }}
      </button>
    </div>
    @if (inCart() > 0) {
      <p class="mt-2 text-xs text-teal-700">
        ✓ Tienes {{ inCart() }} {{ inCart() === 1 ? 'plaza' : 'plazas' }} en el carrito ·
        <a routerLink="/shop/cart" class="font-semibold underline">Ver carrito</a>
      </p>
    }
  `
})
export class AddToCart {
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly cartService = inject(CartService);
  private readonly cartStore = inject(CartStore);
  private readonly alert = inject(AlertService);

  readonly departureId = input.required<string>();
  readonly seatsLeft = input.required<number>();

  readonly quantity = signal(1);
  readonly busy = signal(false);

  /**
   * Idempotency-Key de la acción en curso. Se mantiene si la petición no obtuvo respuesta
   * (timeout o sin conexión): si el usuario vuelve a pulsar, es la MISMA acción y el backend
   * no suma dos veces. Se descarta al terminar bien, con un error de la API o al cambiar la cantidad.
   */
  private pendingKey: string | null = null;

  /** De 1 a las plazas libres (máximo 20, como el backend). */
  readonly options = computed(() => Array.from({ length: Math.min(20, Math.max(this.seatsLeft(), 1)) }, (_, i) => i + 1));
  /** Plazas de esta salida que ya están en el carrito. */
  readonly inCart = computed(
    () => this.cartStore.items().find((item) => item.departure._id === this.departureId())?.quantity ?? 0
  );

  async add(): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      await this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }

    this.pendingKey ??= this.cartService.newIdempotencyKey();
    this.busy.set(true);
    try {
      const message = await this.cartService.add(
        { departureId: this.departureId(), quantity: this.quantity() },
        this.pendingKey
      );
      this.pendingKey = null;
      this.quantity.set(1);
      void this.alert.toast(message);
    } catch (error) {
      // El errorInterceptor ya avisa (sin plazas, salida no disponible...).
      if (!this.mayHaveBeenApplied(error)) this.pendingKey = null;
    } finally {
      this.busy.set(false);
    }
  }

  setQuantity(value: number): void {
    this.quantity.set(value);
    this.pendingKey = null; // otra cantidad = otra acción (con la misma clave el backend daría 422)
  }

  /**
   * Sin respuesta (timeout, sin conexión, 502/504 del gateway): puede que el backend sí lo
   * guardara, así que el reintento debe usar la misma clave.
   */
  private mayHaveBeenApplied(error: unknown): boolean {
    if (error instanceof HttpErrorResponse) {
      return error.status === 0 || error.status === 502 || error.status === 504;
    }
    return (error as { name?: string })?.name === 'TimeoutError';
  }
}
