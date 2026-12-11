import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { ApiResponse } from '../models/api.model';
import { PanelOrder } from '../models/order.model';

/** Pedidos del panel (solo lectura): el admin ve todos; el host, solo los de sus rutas. */
@Injectable({ providedIn: 'root' })
export class OrdersService {
  private readonly api = inject(ApiService);

  /** Filtros: search (nº de pedido, email o nombre) y status. */
  getAll(filters: Record<string, string> = {}): Promise<ApiResponse<PanelOrder[]>> {
    return this.api.get<ApiResponse<PanelOrder[]>>('orders', filters);
  }

  getById(id: string): Promise<ApiResponse<PanelOrder>> {
    return this.api.get<ApiResponse<PanelOrder>>(`orders/${id}`);
  }
}
