import { checkoutService } from "../services/checkout.service.js";
import { respond } from "../utils/response.util.js";

// El carrito y el comprador salen siempre de la sesión (req.user).
export const checkoutController = {
  async checkout(req, res, next) {
    try {
      const data = await checkoutService.checkout(req.user.id, req.body, req.expectedVersion);
      return respond(res, 201, "Pedido creado: completa el pago para confirmar tus reservas", data);
    } catch (error) {
      return next(error);
    }
  }
};
