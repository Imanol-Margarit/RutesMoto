import { paymentService } from "../services/payment.service.js";
import { respond } from "../utils/response.util.js";

// El comprador sale siempre de la sesión (req.user); el pedido, de la URL.
export const paymentController = {
  /** Devuelve el clientSecret del único PaymentIntent del pedido (lo crea o lo reutiliza). */
  async createIntent(req, res, next) {
    try {
      const data = await paymentService.createIntent(req.params.id, req.user.id);
      return respond(res, 200, "Pago preparado", data);
    } catch (error) {
      return next(error);
    }
  },

  /** Comprueba el cobro en Stripe y, si se ha hecho, confirma el pedido y sus reservas. */
  async confirm(req, res, next) {
    try {
      const { alreadyPaid, order } = await paymentService.confirmWithStripe(req.params.id, req.user.id);
      return respond(res, 200, alreadyPaid ? "Este pedido ya estaba pagado" : "Pago confirmado: tus reservas están confirmadas", order);
    } catch (error) {
      return next(error);
    }
  }
};
