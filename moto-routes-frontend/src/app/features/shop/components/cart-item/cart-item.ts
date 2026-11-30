import { Component, computed, inject, input, output, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CartItem } from '../../../../core/models/cart.model';
import { ShopDeparture } from '../../../../core/models/shop.model';
import { ShopService } from '../../../../core/services/shop.service';

/** Cambio que pide la línea; lo aplica la página (que llama al CartService). */
export interface CartItemChange {
  itemId: string;
  quantity?: number;
  departureId?: string;
}

/**
 * Una línea del carrito: ruta, fecha de la salida, cantidad (+/-), cambio de fecha y quitar.
 * No llama a la API: emite eventos y la página decide.
 */
@Component({
  selector: 'app-cart-item',
  imports: [RouterLink, DatePipe, DecimalPipe],
  template: `
    @let it = item();
    <article class="card flex flex-col gap-4 sm:flex-row" [class.opacity-60]="busy()">
      <a [routerLink]="['/shop/rutas', it.route.slug]" class="block h-28 w-full shrink-0 overflow-hidden rounded-xl bg-mint sm:w-40">
        @if (it.route.image) {
          <img [src]="it.route.image.url" [alt]="it.route.image.alt ?? it.route.title" class="h-full w-full object-cover" />
        }
      </a>

      <div class="flex flex-1 flex-col gap-2">
        <div class="flex items-start justify-between gap-3">
          <div>
            <a [routerLink]="['/shop/rutas', it.route.slug]" class="font-semibold text-slate-900 hover:text-teal-700">{{ it.route.title }}</a>
            <p class="text-sm text-slate-500">
              {{ it.departure.startDatetime | date: 'EEEE d MMM y, HH:mm' }} – {{ it.departure.endDatetime | date: 'HH:mm' }}
            </p>
          </div>
          <button type="button" (click)="remove.emit(it._id)" [disabled]="busy()"
                  class="text-sm font-medium text-rose-600 hover:text-rose-700 disabled:opacity-50">Quitar</button>
        </div>

        @if (!it.available) {
          <p class="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            @if (it.seatsLeft > 0) {
              Solo quedan {{ it.seatsLeft }} plazas en esta salida: baja la cantidad o cambia de fecha.
            } @else {
              Esta salida ya no está disponible. Cambia de fecha o quítala. No cuenta en el total.
            }
          </p>
        }

        <!-- Cambio de fecha: carga las salidas de la ruta al abrirlo -->
        @if (editingDate()) {
          <div class="flex flex-wrap items-center gap-2">
            @if (loadingDepartures()) {
              <span class="text-sm text-slate-500">Cargando fechas…</span>
            } @else if (otherDepartures().length === 0) {
              <span class="text-sm text-slate-500">No hay otras fechas disponibles.</span>
            } @else {
              <select #dateSelect class="input !w-auto !py-1.5 text-sm">
                @for (d of otherDepartures(); track d._id) {
                  <option [value]="d._id">{{ d.startDatetime | date: 'EEE d MMM, HH:mm' }} · {{ d.price | number: '1.2-2' }} € · {{ d.seatsLeft }} libres</option>
                }
              </select>
              <button type="button" class="btn-primary !py-1.5 text-sm" [disabled]="busy()"
                      (click)="changeDate(dateSelect.value)">Cambiar</button>
            }
            <button type="button" class="text-sm text-slate-500 hover:text-slate-700" (click)="editingDate.set(false)">Cancelar</button>
          </div>
        } @else {
          <button type="button" class="self-start text-sm font-medium text-teal-700 hover:text-teal-800" (click)="openDates()">
            Cambiar fecha
          </button>
        }

        <div class="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div class="flex items-center gap-2">
            <button type="button" class="grid h-8 w-8 place-items-center rounded-full border border-slate-200 text-lg leading-none hover:bg-slate-50 disabled:opacity-40"
                    aria-label="Una plaza menos" [disabled]="busy() || it.quantity <= 1" (click)="setQuantity(it.quantity - 1)">−</button>
            <span class="w-8 text-center font-semibold" aria-live="polite">{{ it.quantity }}</span>
            <button type="button" class="grid h-8 w-8 place-items-center rounded-full border border-slate-200 text-lg leading-none hover:bg-slate-50 disabled:opacity-40"
                    aria-label="Una plaza más" [disabled]="busy() || it.quantity >= maxQuantity()" (click)="setQuantity(it.quantity + 1)">+</button>
            <span class="text-xs text-slate-500">× {{ it.unitPrice | number: '1.2-2' }} €</span>
          </div>
          <span class="text-lg font-bold" [class.text-slate-900]="it.available" [class.text-slate-400]="!it.available"
                [class.line-through]="!it.available">{{ it.subtotal | number: '1.2-2' }} €</span>
        </div>
      </div>
    </article>
  `
})
export class CartItemCard {
  private readonly shopService = inject(ShopService);

  readonly item = input.required<CartItem>();
  readonly busy = input(false);
  readonly change = output<CartItemChange>();
  readonly remove = output<string>();

  readonly editingDate = signal(false);
  readonly loadingDepartures = signal(false);
  private readonly departures = signal<ShopDeparture[]>([]);

  /** El límite real lo valida el backend; aquí solo se evita pedir más de las plazas libres (máx. 20). */
  readonly maxQuantity = computed(() => Math.min(20, Math.max(this.item().seatsLeft, 1)));
  readonly otherDepartures = computed(() => this.departures().filter((d) => d._id !== this.item().departure._id));

  setQuantity(quantity: number): void {
    this.change.emit({ itemId: this.item()._id, quantity });
  }

  async openDates(): Promise<void> {
    this.editingDate.set(true);
    this.loadingDepartures.set(true);
    try {
      const response = await this.shopService.getRouteDepartures(this.item().route.slug);
      this.departures.set(response.data);
    } catch {
      this.departures.set([]);
    } finally {
      this.loadingDepartures.set(false);
    }
  }

  changeDate(departureId: string): void {
    if (!departureId) return;
    this.change.emit({ itemId: this.item()._id, departureId });
    this.editingDate.set(false);
  }
}
