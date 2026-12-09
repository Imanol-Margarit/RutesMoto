// Tabla: bookings. Reserva/ticket de una línea del pedido, con su localizador (booking_code).
export const bookingModel = {
  table: "bookings",
  columns: {
    id: "id",
    bookingCode: "booking_code",
    orderId: "order_id",
    orderItemId: "order_item_id",
    userId: "user_id",
    departureId: "departure_id",
    quantity: "quantity",
    amount: "amount",
    status: "status"
  }
};
