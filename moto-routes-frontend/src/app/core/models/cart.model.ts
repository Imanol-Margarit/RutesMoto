/** Línea del carrito: una salida concreta (departure) con sus plazas. Precios calculados por el backend. */
export interface CartItem {
  _id: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  /** false si la salida ya no se puede reservar o no quedan plazas suficientes. */
  available: boolean;
  seatsLeft: number;
  addedAt: string;
  departure: { _id: string; startDatetime: string; endDatetime: string };
  route: { _id: string; title: string; slug: string; image: { url: string; alt: string | null } | null };
}

export interface CartSummary {
  lines: number;
  totalItems: number;
  total: number;
  currency: string;
  unavailableItems: number;
}

/** Respuesta de todos los endpoints de /cart. */
export interface Cart {
  _id: string | null;
  status: 'active' | 'converted' | 'abandoned';
  /** Bloqueo optimista: se envía en If-Match al cambiar, quitar o vaciar. 0 = todavía sin carrito. */
  version: number;
  items: CartItem[];
  summary: CartSummary;
}

export interface AddCartItemInput {
  departureId: string;
  quantity: number;
}

export interface UpdateCartItemInput {
  departureId?: string;
  quantity?: number;
}
