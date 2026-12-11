import { orderService } from "../services/order.service.js";
import { respond } from "../utils/response.util.js";

export const orderController = {
  async list(req, res, next) {
    try {
      const data = await orderService.list(req.query, req.user);
      return respond(res, 200, "Listado de pedidos obtenido correctamente", data);
    } catch (error) {
      return next(error);
    }
  },

  async getById(req, res, next) {
    try {
      const data = await orderService.getById(req.params.id, req.user);
      return respond(res, 200, "Pedido obtenido correctamente", data);
    } catch (error) {
      return next(error);
    }
  }
};
