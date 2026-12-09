import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { ApiResponse } from '../models/api.model';
import { Booking } from '../models/booking.model';

@Injectable({ providedIn: 'root' })
export class BookingsService {
  private readonly api = inject(ApiService);

  /** Reservas del usuario de la sesión (perfil). */
  getMine(): Promise<ApiResponse<Booking[]>> {
    return this.api.get<ApiResponse<Booking[]>>('bookings/me');
  }

  /** Todas las reservas (panel admin/host). Filtros: search y status. */
  getAll(filters: Record<string, string> = {}): Promise<ApiResponse<Booking[]>> {
    return this.api.get<ApiResponse<Booking[]>>('bookings', filters);
  }
}
