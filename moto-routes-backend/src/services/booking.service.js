import { bookingRepository } from "../repositories/booking.repository.js";
import { BOOKING_FILTERS, parseListQuery } from "../utils/list-filters.js";

export const bookingService = {
  /** Reservas del usuario de la sesión (perfil). */
  async listMine(userId) {
    return bookingRepository.findByUser(userId);
  },

  /** Todas las reservas (panel admin/host). */
  async list(query) {
    return bookingRepository.findAll(parseListQuery(query, BOOKING_FILTERS));
  }
};
