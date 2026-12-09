import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { CartService } from './cart.service';
import { PendingPaymentsService } from './pending-payments.service';
import { ApiResponse } from '../models/api.model';
import { CheckoutInput, Order, PaymentIntentResult } from '../models/order.model';
import { CartStore } from '../stores/cart.store';

/**
 * Compra con Stripe (el backend decide siempre los estados; Stripe solo cobra):
 * 1. checkout(): POST /checkout. Aparta las plazas y crea el pedido pendiente de pago.
 *    Envía If-Match (versión del carrito) e Idempotency-Key. Después se recarga el carrito.
 * 2. createIntent(): POST /payments/:orderId/intent. Devuelve el clientSecret del ÚNICO
 *    PaymentIntent del pedido (se reutiliza en recargas y reintentos).
 * 3. (en el navegador) stripe.confirmPayment(...) cobra con la tarjeta.
 * 4. confirm(): POST /payments/:orderId/confirm. El backend consulta Stripe y confirma. Idempotente.
 * Tras crear el pedido y tras confirmar se recargan los pagos pendientes (campana del header).
 */
@Injectable({ providedIn: 'root' })
export class CheckoutService {
  private readonly api = inject(ApiService);
  private readonly cartService = inject(CartService);
  private readonly cartStore = inject(CartStore);
  private readonly pendingPayments = inject(PendingPaymentsService);

  async checkout(input: CheckoutInput, idempotencyKey: string): Promise<ApiResponse<Order>> {
    try {
      return await this.api.post<ApiResponse<Order>>('checkout', input, {
        'If-Match': `"${this.cartStore.version()}"`,
        'Idempotency-Key': idempotencyKey
      });
    } finally {
      void this.cartService.load();
      void this.pendingPayments.load();
    }
  }

  createIntent(orderId: string): Promise<ApiResponse<PaymentIntentResult>> {
    return this.api.post<ApiResponse<PaymentIntentResult>>(`payments/${orderId}/intent`, {});
  }

  async confirm(orderId: string, idempotencyKey: string): Promise<ApiResponse<Order>> {
    try {
      return await this.api.post<ApiResponse<Order>>(`payments/${orderId}/confirm`, {}, { 'Idempotency-Key': idempotencyKey });
    } finally {
      void this.pendingPayments.load();
    }
  }
}
