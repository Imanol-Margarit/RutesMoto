import { bookingRepository } from "../repositories/booking.repository.js";
import { BOOKING_FILTERS, parseListQuery } from "../utils/list-filters.js";

export const bookingService = {
  /** Reservas del usuario de la sesión (perfil). */
  async listMine(userId) {
    return bookingRepository.findByUser(userId);
  },

  /** Reservas del panel: el admin ve todas; el host, solo las de sus rutas. */
  async list(query, user) {
    const hostUserId = user.role === "host" ? user.id : null;
    return bookingRepository.findAll(parseListQuery(query, BOOKING_FILTERS), { hostUserId });
  }
};
