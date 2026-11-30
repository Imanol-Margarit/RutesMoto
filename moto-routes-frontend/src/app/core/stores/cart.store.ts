import { Injectable, computed, signal } from '@angular/core';
import { Cart } from '../models/cart.model';

/**
 * Estado del carrito (signals). Siempre se guarda el carrito tal cual lo devuelve el backend:
 * los totales NO se calculan aquí, así nunca se descuadran con la API.
 */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly _cart = signal<Cart | null>(null);
  private readonly _loading = signal(false);
  /** Línea que se está modificando (para su loader), o 'all' al vaciar. */
  private readonly _busyId = signal<string | null>(null);

  readonly cart = this._cart.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly busyId = this._busyId.asReadonly();

  readonly loaded = computed(() => this._cart() !== null);
  readonly items = computed(() => this._cart()?.items ?? []);
  readonly summary = computed(() => this._cart()?.summary ?? null);
  /** Número que pinta el badge del header (plazas totales). */
  readonly count = computed(() => this._cart()?.summary.totalItems ?? 0);
  readonly isEmpty = computed(() => this.items().length === 0);

  /** Versión que se envía en If-Match (0 si todavía no hay carrito). */
  readonly version = computed(() => this._cart()?.version ?? 0);

  /**
   * Guarda el carrito de la API. Si llega una respuesta más antigua que la que ya hay
   * (versión menor, p. ej. un GET lento que termina después de un PUT), se ignora.
   */
  setCart(cart: Cart): void {
    const current = this._cart();
    // Solo se compara dentro del mismo carrito (tras un checkout futuro habrá otro, que empieza en 1).
    if (current && current._id === cart._id && cart.version < current.version) return;
    this._cart.set(cart);
  }

  setLoading(value: boolean): void {
    this._loading.set(value);
  }

  setBusy(id: string | null): void {
    this._busyId.set(id);
  }

  clear(): void {
    this._cart.set(null);
    this._busyId.set(null);
  }
}
