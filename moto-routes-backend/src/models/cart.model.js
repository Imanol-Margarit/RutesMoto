// Tabla: carts. Un carrito 'active' por usuario (user_id -> userId).
export const cartModel = {
  table: "carts",
  columns: {
    id: "id",
    userId: "user_id",
    status: "status"
  }
};

// Tabla: cart_items. Una salida concreta (departure_id -> departureId) con su cantidad de plazas.
export const cartItemModel = {
  table: "cart_items",
  columns: {
    id: "id",
    cartId: "cart_id",
    departureId: "departure_id",
    quantity: "quantity"
  }
};
