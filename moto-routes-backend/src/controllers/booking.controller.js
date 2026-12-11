import { bookingService } from "../services/booking.service.js";
import { respond } from "../utils/response.util.js";

export const bookingController = {
  async listMine(req, res, next) {
    try {
      const data = await bookingService.listMine(req.user.id);
      return respond(res, 200, "Tus reservas", data);
    } catch (error) {
      return next(error);
    }
  },

  async list(req, res, next) {
    try {
      const data = await bookingService.list(req.query, req.user);
      return respond(res, 200, "Listado de reservas obtenido correctamente", data);
    } catch (error) {
      return next(error);
    }
  }
};
