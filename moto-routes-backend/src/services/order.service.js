import { orderRepository } from "../repositories/order.repository.js";
import { AppError } from "../utils/app-error.js";
import { ORDER_FILTERS, parseListQuery } from "../utils/list-filters.js";

// El admin ve todos los pedidos; el host, solo los que tienen líneas de sus rutas (y solo esas líneas).
const scopeFor = (user) => ({ hostUserId: user.role === "host" ? user.id : null });

export const orderService = {
  /** Pedidos del panel (solo lectura). */
  async list(query, user) {
    return orderRepository.findAllForPanel(parseListQuery(query, ORDER_FILTERS), scopeFor(user));
  },

  /** Detalle de un pedido del panel. 404 si no existe o, para un host, si no tiene líneas suyas. */
  async getById(orderId, user) {
    const order = await orderRepository.findByIdForPanel(orderId, scopeFor(user));
    if (!order) throw new AppError("Pedido no encontrado", 404);
    return order;
  }
};
