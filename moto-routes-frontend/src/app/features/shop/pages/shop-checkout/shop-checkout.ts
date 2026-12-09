import { Component, ElementRef, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Appearance, Stripe, StripeElements, StripePaymentElement, loadStripe } from '@stripe/stripe-js';
import { environment } from '../../../../../environments/environment';
import { AuthStore } from '../../../../auth/auth.store';
import { CartService } from '../../../../core/services/cart.service';
import { CheckoutService } from '../../../../core/services/checkout.service';
import { CartStore } from '../../../../core/stores/cart.store';
import { Order } from '../../../../core/models/order.model';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { SkeletonLoader } from '../../../../shared/components/skeleton-loader/skeleton-loader';

/** Stripe.js se carga una sola vez para toda la app. */
let stripePromise: Promise<Stripe | null> | null = null;
const getStripe = () => (stripePromise ??= loadStripe(environment.stripePublishableKey));

/** El formulario de Stripe va en un iframe: se le pasan los colores y la tipografía de la app. */
const STRIPE_FONTS = [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600&display=swap' }];
const STRIPE_APPEARANCE: Appearance = {
  theme: 'stripe',
  variables: {
    colorPrimary: '#0f766e',
    colorText: '#0f172a',
    colorTextSecondary: '#64748b',
    colorDanger: '#e11d48',
    fontFamily: "'Space Grotesk', 'Segoe UI', sans-serif",
    borderRadius: '12px',
    spacingUnit: '4px'
  },
  rules: {
    '.Input': { borderColor: '#e2e8f0', boxShadow: 'none', padding: '12px' },
    '.Input:focus': { borderColor: '#0f766e', boxShadow: '0 0 0 3px rgba(15, 118, 110, 0.15)' },
    '.Label': { fontWeight: '500', color: '#334155' },
    '.Tab': { borderColor: '#e2e8f0', boxShadow: 'none' },
    '.Tab--selected': { borderColor: '#0f766e', boxShadow: '0 0 0 1px #0f766e' }
  }
};

/**
 * /shop/checkout (con authGuard). Compra con Stripe en dos pasos:
 * 1. "Confirmar pedido": el backend aparta las plazas y crea el pedido pendiente.
 * 2. Pago: se pide el PaymentIntent (/intent), se muestra el Payment Element de Stripe,
 *    stripe.confirmPayment cobra y el backend lo comprueba en Stripe (/confirm).
 *
 * /shop/checkout?order=<id> reanuda el pago de un pedido pendiente (recarga del navegador,
 * vuelta de la verificación 3D Secure, campana o "Mis reservas"). Si Stripe ya había cobrado,
 * se salta la tarjeta y se confirma directamente. El backend es la única fuente de verdad.
 */
@Component({
  selector: 'app-shop-checkout',
  imports: [RouterLink, DatePipe, DecimalPipe, EmptyState, SkeletonLoader],
  template: `
    <section class="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <p class="page-eyebrow">Tu cuenta</p>
      <h1 class="mb-6 text-3xl font-bold tracking-tight text-slate-900">{{ title() }}</h1>

      @if (order(); as o) {
        @if (o.status === 'pending' && !expired()) {
          <!-- Pago pendiente: pedido a la izquierda, pago a la derecha -->
          <div class="grid gap-6 lg:grid-cols-[1fr_420px]">
            <div class="card space-y-4 self-start">
              <div>
                <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Pedido</p>
                <p class="text-xl font-bold text-slate-900">{{ o.orderNumber }}</p>
                <p class="mt-1 text-sm text-amber-700">Plazas apartadas. Completa el pago para confirmar tus reservas.</p>
              </div>
              <ul class="divide-y divide-slate-100">
                @for (item of o.items; track item._id) {
                  <li class="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p class="font-medium text-slate-900">{{ item.route.title }}</p>
                      <p class="text-slate-500">
                        {{ item.departure.startDatetime | date: 'EEEE d MMM y, HH:mm' }}
                        · {{ item.quantity }} {{ item.quantity === 1 ? 'plaza' : 'plazas' }}
                      </p>
                    </div>
                    <p class="font-semibold text-slate-900">{{ item.subtotal | number: '1.2-2' }} €</p>
                  </li>
                }
              </ul>
              <div class="flex items-center justify-between border-t border-slate-100 pt-3">
                <span class="font-semibold text-slate-900">Total</span>
                <span class="text-xl font-bold text-slate-900">{{ o.totalAmount | number: '1.2-2' }} €</span>
              </div>
            </div>

            <div class="card space-y-5 self-start">
              <div class="flex items-center justify-between gap-3">
                <h2 class="text-lg font-semibold text-slate-900">Pago con tarjeta</h2>
                <span class="flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-800"
                      title="Tiempo para pagar antes de que se liberen las plazas">
                  <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
                  </svg>
                  <span class="font-mono">{{ countdown() }}</span>
                </span>
              </div>

              <!-- Aquí se monta el Payment Element de Stripe (los datos de la tarjeta no pasan por nuestro servidor).
                   Mientras carga se ve un esqueleto encima: el hueco no se oculta para que Stripe pueda pintarse. -->
              <div class="relative" [class.min-h-44]="elementLoading()">
                <div #paymentElement class="transition-opacity" [class.opacity-0]="elementLoading()"></div>
                @if (elementLoading()) {
                  <div class="absolute inset-0 space-y-3 animate-pulse">
                    <div class="h-3 w-24 rounded bg-slate-200"></div>
                    <div class="h-11 rounded-xl bg-slate-100"></div>
                    <div class="grid grid-cols-2 gap-3">
                      <div class="h-11 rounded-xl bg-slate-100"></div>
                      <div class="h-11 rounded-xl bg-slate-100"></div>
                    </div>
                  </div>
                }
              </div>

              @if (paymentError(); as message) {
                <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ message }}</div>
              }

              @if (paymentReady() || elementLoading()) {
                <button type="button" class="btn-primary flex w-full items-center justify-center gap-2 !py-3 text-base"
                        [disabled]="busy() || !paymentReady()" (click)="pay()">
                  <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                    <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
                  </svg>
                  {{ busy() ? 'Procesando pago…' : 'Pagar ' + (o.totalAmount | number: '1.2-2') + ' €' }}
                </button>
              } @else if (!busy()) {
                <button type="button" class="btn-secondary w-full !py-3" (click)="startPayment(o._id)">Reintentar</button>
              }

              <div class="space-y-1 text-center text-xs text-slate-400">
                <p>Pago seguro con Stripe. Tus datos de tarjeta no se guardan en Motoruta.</p>
                <p>Modo test: <span class="font-mono text-slate-500">4242 4242 4242 4242</span>, cualquier fecha futura y CVC.</p>
              </div>
            </div>
          </div>
        } @else {
          <!-- Pagado o caducado -->
          <div class="card mx-auto max-w-2xl space-y-5">
            <div>
              <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Pedido</p>
              <p class="text-xl font-bold text-slate-900">{{ o.orderNumber }}</p>
              @if (o.status === 'paid') {
                <p class="mt-1 text-sm text-teal-700">
                  Pago aprobado · {{ o.totalAmount | number: '1.2-2' }} €
                  @if (o.payment?.transactionRef) { · Ref. {{ o.payment?.transactionRef }} }
                </p>
              } @else {
                <p class="mt-1 text-sm text-rose-600">{{ paymentError() ?? 'El plazo de pago ha caducado y las plazas se han liberado.' }}</p>
              }
            </div>

            <ul class="divide-y divide-slate-100">
              @for (item of o.items; track item._id) {
                <li class="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div>
                    <p class="font-medium text-slate-900">{{ item.route.title }}</p>
                    <p class="text-slate-500">
                      {{ item.departure.startDatetime | date: 'EEEE d MMM y, HH:mm' }}
                      · {{ item.quantity }} × {{ item.unitPrice | number: '1.2-2' }} €
                    </p>
                  </div>
                  <span class="rounded-lg px-3 py-1.5 font-mono text-sm font-semibold"
                        [class]="o.status === 'paid' ? 'bg-teal-50 text-teal-800' : 'bg-slate-100 text-slate-500'">
                    {{ item.bookingCode }}
                  </span>
                </li>
              }
            </ul>

            <div class="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              @if (o.status === 'paid') {
                <a routerLink="/profile" fragment="reservas" class="btn-primary">Ver mis reservas</a>
                <a routerLink="/shop/rutas" class="btn-secondary">Seguir explorando</a>
              } @else {
                <a routerLink="/shop/rutas" class="btn-primary">Volver a las rutas</a>
              }
            </div>
          </div>
        }
      } @else if (resuming()) {
        <app-skeleton-loader />
      } @else if (store.loading() && !store.loaded()) {
        <app-skeleton-loader />
      } @else if (store.isEmpty()) {
        <app-empty-state heading="Tu carrito está vacío"
                         message="Añade alguna salida antes de finalizar la compra."
                         actionLabel="Ver rutas" actionLink="/shop/rutas" />
      } @else {
        @let s = store.summary()!;
        <div class="grid gap-8 lg:grid-cols-[1fr_320px]">
          <div class="card space-y-4">
            <h2 class="text-lg font-semibold text-slate-900">Tu pedido</h2>
            <ul class="divide-y divide-slate-100">
              @for (item of store.items(); track item._id) {
                <li class="flex justify-between gap-4 py-3 text-sm">
                  <div>
                    <p class="font-medium text-slate-900">{{ item.route.title }}</p>
                    <p class="text-slate-500">
                      {{ item.departure.startDatetime | date: 'EEEE d MMM y, HH:mm' }}
                      · {{ item.quantity }} × {{ item.unitPrice | number: '1.2-2' }} €
                    </p>
                  </div>
                  <p class="font-semibold text-slate-900">{{ item.subtotal | number: '1.2-2' }} €</p>
                </li>
              }
            </ul>
            <p class="text-xs text-slate-400">
              Al confirmar, apartamos tus plazas durante unos minutos mientras completas el pago con tarjeta.
            </p>
          </div>

          <aside class="card sticky top-24 space-y-4 self-start">
            <h2 class="text-lg font-semibold text-slate-900">Resumen</h2>
            <dl class="space-y-2 text-sm">
              <div class="flex justify-between">
                <dt class="text-slate-500">Plazas</dt>
                <dd class="font-medium text-slate-900">{{ s.totalItems }}</dd>
              </div>
              <div class="flex justify-between border-t border-slate-100 pt-3 text-base">
                <dt class="font-semibold text-slate-900">Total</dt>
                <dd class="font-bold text-slate-900">{{ s.total | number: '1.2-2' }} €</dd>
              </div>
            </dl>

            @if (!isCustomer()) {
              <p class="text-sm text-amber-700">Solo las cuentas de cliente pueden comprar y pagar reservas.</p>
            } @else if (s.unavailableItems > 0) {
              <p class="text-sm text-rose-600">Hay salidas no disponibles en tu carrito. Quítalas antes de continuar.</p>
              <a routerLink="/shop/cart" class="btn-secondary w-full text-center">Volver al carrito</a>
            } @else {
              <button type="button" class="btn-primary w-full" [disabled]="busy()" (click)="confirmOrder()">
                {{ busy() ? 'Apartando plazas…' : 'Confirmar pedido' }}
              </button>
            }
            <a routerLink="/shop/cart" class="block text-center text-sm text-slate-500 hover:text-slate-700">Volver al carrito</a>
          </aside>
        </div>
      }
    </section>
  `
})
export class ShopCheckout implements OnInit, OnDestroy {
  readonly store = inject(CartStore);
  private readonly cartService = inject(CartService);
  private readonly checkoutService = inject(CheckoutService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);

  /** Stripe es solo para clientes (el backend también lo exige). */
  readonly isCustomer = computed(() => this.auth.role() === 'user');

  readonly busy = signal(false);
  readonly resuming = signal(false);
  readonly order = signal<Order | null>(null);
  /** El Payment Element está montado y cargado: solo entonces se puede pagar. */
  readonly paymentReady = signal(false);
  /** Se está cargando el formulario de Stripe (se muestra un esqueleto). */
  readonly elementLoading = signal(false);
  readonly paymentError = signal<string | null>(null);
  /** El backend respondió que el pedido ya no se puede pagar (caducado o cancelado). */
  private readonly expiredByApi = signal(false);

  private readonly paymentContainer = viewChild<ElementRef<HTMLDivElement>>('paymentElement');
  private stripe: Stripe | null = null;
  private elements: StripeElements | null = null;
  private paymentElement: StripePaymentElement | null = null;
  /** Nodo donde está montado el Payment Element (si Angular recrea el hueco, se vuelve a montar). */
  private mountedOn: HTMLElement | null = null;
  /** Avisa al effect de que hay un Payment Element nuevo que montar. */
  private readonly elementVersion = signal(0);

  /** Reloj para la cuenta atrás (solo visual: quien decide si caducó es el backend). */
  private readonly now = signal(Date.now());
  private timer?: ReturnType<typeof setInterval>;

  readonly secondsLeft = computed(() => {
    const expiresAt = this.order()?.expiresAt;
    if (!expiresAt) return 0;
    return Math.max(0, Math.floor((new Date(expiresAt).getTime() - this.now()) / 1000));
  });
  readonly expired = computed(() => this.expiredByApi() || (this.order()?.status === 'pending' && this.secondsLeft() === 0));
  readonly countdown = computed(() => {
    const total = this.secondsLeft();
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  });
  readonly title = computed(() => {
    const order = this.order();
    if (!order) return 'Finalizar compra';
    if (order.status === 'paid') return 'Compra realizada';
    return this.expired() ? 'Pedido caducado' : 'Completa el pago';
  });

  /**
   * Idempotency-Key de la acción en curso (confirmar pedido o confirmar pago). Se mantiene si la
   * petición no obtuvo respuesta (timeout, sin conexión, 502/504): al reintentar es la MISMA acción.
   */
  private pendingKey: string | null = null;

  constructor() {
    // Monta el Payment Element en cuanto existen el elemento y su hueco en pantalla.
    // Si Angular recrea el hueco, lo desmonta del viejo y lo monta en el nuevo.
    effect(() => {
      const container = this.paymentContainer()?.nativeElement;
      this.elementVersion();
      if (!container || !this.paymentElement || this.mountedOn === container) return;
      if (this.mountedOn) this.paymentElement.unmount();
      this.paymentElement.mount(container);
      this.mountedOn = container;
    });
  }

  ngOnInit(): void {
    this.timer = setInterval(() => this.now.set(Date.now()), 1000);

    const orderId = this.route.snapshot.queryParamMap.get('order');
    if (orderId) {
      void this.resume(orderId);
    } else {
      // Siempre fresco al entrar: se compra exactamente el carrito (y la versión) que se ve.
      void this.cartService.load();
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.destroyPaymentElement();
  }

  /** Paso 1: aparta las plazas y crea el pedido pendiente; después prepara el pago. */
  async confirmOrder(): Promise<void> {
    const order = await this.withKey((key) => this.checkoutService.checkout({ paymentMethod: 'card' }, key));
    if (!order) return;
    this.order.set(order);
    // El pedido queda en la URL: una recarga del navegador reanuda el pago, no crea otro pedido.
    void this.router.navigate([], { relativeTo: this.route, queryParams: { order: order._id }, replaceUrl: true });
    await this.startPayment(order._id);
  }

  /** Pide el PaymentIntent (el mismo siempre) y prepara el formulario de Stripe. */
  async startPayment(orderId: string): Promise<void> {
    this.busy.set(true);
    this.paymentError.set(null);
    this.destroyPaymentElement();
    try {
      const { data } = await this.checkoutService.createIntent(orderId);
      this.order.set(data.order);

      // Stripe ya cobró (recarga tras pagar, vuelta del 3D Secure o timeout del /confirm): confirmar.
      if (data.intentStatus === 'succeeded' || !data.clientSecret) {
        if (data.order.status !== 'paid') await this.confirmPaymentInBackend(orderId);
        return;
      }

      if (!environment.stripePublishableKey) {
        throw new Error('Falta la clave publicable de Stripe (stripePublishableKey en environment.ts).');
      }
      this.stripe = await getStripe();
      if (!this.stripe) throw new Error('No se pudo cargar Stripe.');

      this.elements = this.stripe.elements({
        clientSecret: data.clientSecret,
        appearance: STRIPE_APPEARANCE,
        fonts: STRIPE_FONTS,
        locale: 'es'
      });
      const element = this.elements.create('payment', { layout: 'tabs' });
      // 'ready': montado y cargado -> se activa "Pagar". 'loaderror': Stripe no pudo cargarlo.
      element.on('ready', () => {
        this.elementLoading.set(false);
        this.paymentReady.set(true);
      });
      element.on('loaderror', (event) => {
        this.elementLoading.set(false);
        this.paymentReady.set(false);
        this.paymentError.set(event.error?.message ?? 'No se pudo cargar el formulario de pago. Pulsa Reintentar.');
      });
      this.paymentElement = element;
      this.elementLoading.set(true);
      this.elementVersion.update((v) => v + 1); // el effect lo monta en el hueco
    } catch (error) {
      this.destroyPaymentElement();
      this.handleError(error, 'No se pudo preparar el pago. Pulsa Reintentar.');
    } finally {
      this.busy.set(false);
    }
  }

  /** Paso 2: Stripe cobra con la tarjeta y el backend lo comprueba y confirma. */
  async pay(): Promise<void> {
    const order = this.order();
    if (!this.stripe || !this.elements || !order || this.busy() || !this.paymentReady()) return;

    this.busy.set(true);
    this.paymentError.set(null);
    try {
      const { error, paymentIntent } = await this.stripe.confirmPayment({
        elements: this.elements,
        confirmParams: { return_url: `${window.location.origin}/shop/checkout?order=${order._id}` },
        redirect: 'if_required'
      });

      if (error) {
        // Tarjeta rechazada, datos incorrectos o pago cancelado: se puede reintentar.
        this.paymentError.set(error.message ?? 'El pago no se ha completado.');
        return;
      }
      if (paymentIntent?.status === 'processing') {
        this.paymentError.set('Stripe está procesando el pago. Espera unos segundos y recarga la página.');
        return;
      }
      if (paymentIntent?.status !== 'succeeded') {
        this.paymentError.set('El pago no se ha completado. Inténtalo de nuevo.');
        return;
      }

      await this.confirmPaymentInBackend(order._id);
    } catch (error) {
      this.handleError(error, 'No se pudo completar el pago.');
    } finally {
      this.busy.set(false);
    }
  }

  /** Reanuda un pedido pendiente desde la URL (?order=<id>). */
  private async resume(orderId: string): Promise<void> {
    this.resuming.set(true);
    try {
      await this.startPayment(orderId);
    } finally {
      this.resuming.set(false);
    }
  }

  /** POST /confirm (idempotente): el backend consulta Stripe y confirma el pedido y las reservas. */
  private async confirmPaymentInBackend(orderId: string): Promise<void> {
    const order = await this.withKey((key) => this.checkoutService.confirm(orderId, key));
    if (order) {
      this.order.set(order);
      this.destroyPaymentElement();
    }
  }

  private destroyPaymentElement(): void {
    this.paymentElement?.destroy();
    this.paymentElement = null;
    this.mountedOn = null;
    this.paymentReady.set(false);
    this.elementLoading.set(false);
  }

  /** Ejecuta una acción con Idempotency-Key. Devuelve los datos o null si falló (ya avisado). */
  private async withKey(action: (key: string) => Promise<{ data: Order }>): Promise<Order | null> {
    this.pendingKey ??= this.cartService.newIdempotencyKey();
    this.busy.set(true);
    try {
      const response = await action(this.pendingKey);
      this.pendingKey = null;
      return response.data;
    } catch (error) {
      if (!this.mayHaveBeenApplied(error)) this.pendingKey = null;
      this.handleError(error, 'No se pudo completar la operación.');
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  /** Los errores HTTP ya los avisa el errorInterceptor; aquí se reflejan en la página. */
  private handleError(error: unknown, fallback: string): void {
    if (error instanceof HttpErrorResponse) {
      const message: string = error.error?.message ?? fallback;
      if (this.order() && error.status === 409 && /caduc|cancelad|ya no se puede pagar/i.test(message)) {
        this.expiredByApi.set(true);
      }
      this.paymentError.set(message);
      return;
    }
    this.paymentError.set(error instanceof Error ? error.message : fallback);
  }

  private mayHaveBeenApplied(error: unknown): boolean {
    if (error instanceof HttpErrorResponse) {
      return error.status === 0 || error.status === 502 || error.status === 504;
    }
    return (error as { name?: string })?.name === 'TimeoutError';
  }
}
