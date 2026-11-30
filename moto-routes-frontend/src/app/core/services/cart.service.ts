import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ApiService } from './api.service';
import { ApiResponse } from '../models/api.model';
import { AddCartItemInput, Cart, UpdateCartItemInput } from '../models/cart.model';
import { CartStore } from '../stores/cart.store';
import { AuthStore } from '../../auth/auth.store';

/**
 * Carrito del usuario logueado. Cada endpoint devuelve el carrito completo recalculado,
 * así que después de cada acción se guarda la respuesta en el store.
 * - Cambiar, quitar y vaciar envían If-Match con la versión del carrito (bloqueo optimista):
 *   si otra pestaña lo cambió antes, la API responde 409 y aquí se recarga.
 * - Añadir envía Idempotency-Key: si la petición se repite, la API no suma dos veces.
 * Los errores los avisa el errorInterceptor; aquí se relanzan para que el componente sepa que falló.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly api = inject(ApiService);
  private readonly store = inject(CartStore);
  private readonly auth = inject(AuthStore);
  private readonly userId = computed(() => this.auth.user()?._id ?? null);

  constructor() {
    // Login -> carga el carrito; logout -> lo vacía (cambia de usuario).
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
    this.store.setLoading(true);
    try {
      const response = await this.api.get<ApiResponse<Cart>>('cart');
      this.store.setCart(response.data);
    } catch {
      // El errorInterceptor ya avisa.
    } finally {
      this.store.setLoading(false);
    }
  }

  /** Clave nueva para una acción del usuario. Reutilizarla en un reintento evita duplicados. */
  newIdempotencyKey(): string {
    return crypto.randomUUID();
  }

  /**
   * Añade una salida. Si ya estaba, el backend suma la cantidad. Devuelve el mensaje de la API.
   * idempotencyKey: la misma mientras sea la misma acción (reintento tras un timeout).
   */
  add(input: AddCartItemInput, idempotencyKey: string): Promise<string> {
    return this.run(null, () =>
      this.api.post<ApiResponse<Cart>>('cart/items', input, { 'Idempotency-Key': idempotencyKey })
    );
  }

  update(itemId: string, changes: UpdateCartItemInput): Promise<string> {
    return this.run(itemId, () => this.api.put<ApiResponse<Cart>>(`cart/items/${itemId}`, changes, this.ifMatch()));
  }

  remove(itemId: string): Promise<string> {
    return this.run(itemId, () => this.api.delete<ApiResponse<Cart>>(`cart/items/${itemId}`, this.ifMatch()));
  }

  clearAll(): Promise<string> {
    return this.run('all', () => this.api.delete<ApiResponse<Cart>>('cart/clear', this.ifMatch()));
  }

  /** Versión del carrito que está viendo el usuario. */
  private ifMatch(): Record<string, string> {
    return { 'If-Match': `"${this.store.version()}"` };
  }

  private async run(busyId: string | null, request: () => Promise<ApiResponse<Cart>>): Promise<string> {
    this.store.setBusy(busyId);
    try {
      const response = await request();
      this.store.setCart(response.data);
      return response.message;
    } catch (error) {
      // 409 de versión (otra pestaña), plazas agotadas...: se recarga para mostrar el estado real.
      void this.load();
      throw error;
    } finally {
      this.store.setBusy(null);
    }
  }
}
