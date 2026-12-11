import { parseListQuery, DEPARTURE_FILTERS } from "../utils/list-filters.js";
import { randomUUID } from "node:crypto";
import { departureRepository } from "../repositories/departure.repository.js";
import { bookingRepository } from "../repositories/booking.repository.js";
import { buildSku } from "../utils/sku.util.js";
import { routeRepository } from "../repositories/route.repository.js";
import { AppError } from "../utils/app-error.js";
import { generateSlug } from "../utils/slug.util.js";

// Slug de la salida: "<slug-de-la-ruta> <fecha>". Si ya existe, añade -2, -3...
async function buildSlug(routeId, startDatetime, excludeId = null) {
  const route = await routeRepository.findById(routeId);
  if (!route) throw new AppError("La ruta indicada no existe", 400);

  const date = new Date(startDatetime).toISOString().slice(0, 10);
  const root = generateSlug(`${route.slug} ${date}`) || "salida";
  let candidate = root;
  let suffix = 2;
  while (await departureRepository.slugExists(candidate, excludeId)) {
    candidate = `${root}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

const notFound = () => new AppError("Salida no encontrada", 404);

/**
 * Borrar o cancelar exige que la salida no tenga plazas vendidas ni apartadas (lo comprueba el
 * propio UPDATE). Si no se pudo, decide si es 404 (no existe) o 409 (tiene reservas).
 */
async function seatsConflictOrNotFound(id) {
  const current = await departureRepository.findById(id);
  if (!current) return notFound();
  return new AppError(
    `La salida tiene ${current.bookedParticipants} plazas vendidas y ${current.reservedParticipants} pendientes de pago: ` +
      "no se puede borrar ni cancelar. Desactívala para dejar de venderla",
    409
  );
}

export const departureService = {
  async list(query = {}) {
    return departureRepository.findAll(parseListQuery(query, DEPARTURE_FILTERS));
  },

  async listActive() {
    return departureRepository.findAll({ isActive: true });
  },

  async listInactive() {
    return departureRepository.findAll({ isActive: false });
  },

  async listDeleted() {
    return departureRepository.findDeleted();
  },

  async getById(id) {
    const departure = await departureRepository.findById(id);
    if (!departure) throw notFound();
    return departure;
  },

  async getBySlug(slug) {
    const departure = await departureRepository.findBySlug(slug);
    if (!departure) throw notFound();
    return departure;
  },

  async getBySku(sku) {
    const departure = await departureRepository.findBySku(sku);
    if (!departure) throw notFound();
    return departure;
  },

  async create(payload) {
    const id = randomUUID();
    const slug = await buildSlug(payload.routeId, payload.startDatetime);
    const sku = buildSku(payload.routeId, payload.startDatetime, id);
    return departureRepository.create({ ...payload, id, slug, sku });
  },

  async update(id, payload) {
    // 1. Validar el id
    if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new AppError("El id debe ser un UUID válido", 400);
    }

    // 2. Buscar la salida
    const current = await departureRepository.findById(id);
    if (!current) throw notFound();

    // 3. Validar con los valores finales (los guardados + los que llegan)
    const merged = { ...current, ...payload };

    if (new Date(merged.endDatetime) <= new Date(merged.startDatetime)) {
      throw new AppError("La fecha de fin debe ser posterior a la de inicio", 400);
    }

    if (merged.bookedParticipants > merged.capacity) {
      throw new AppError("Las plazas reservadas no pueden superar la capacidad", 400);
    }

    // Las plazas apartadas por checkouts pendientes también ocupan capacidad.
    if (merged.bookedParticipants + (merged.reservedParticipants ?? 0) > merged.capacity) {
      throw new AppError("Hay plazas apartadas en pagos pendientes: la capacidad no puede ser menor que vendidas + apartadas", 400);
    }

    // 4. Preparar los datos a guardar (el slug depende de la ruta y de la fecha)
    const data = { ...payload };
    if (payload.routeId !== undefined || payload.startDatetime !== undefined) {
      data.slug = await buildSlug(
        payload.routeId ?? current.routeId,
        payload.startDatetime ?? current.startDatetime,
        id
      );
    }

    if (payload.routeId !== undefined || payload.startDatetime !== undefined) {
      data.sku = buildSku(
        payload.routeId ?? current.routeId,
        payload.startDatetime ?? current.startDatetime,
        id
      );
    }

    // 5. Guardar (cancelar solo si no tiene plazas vendidas ni apartadas)
    const cancelling = payload.status === "cancelled" && current.status !== "cancelled";
    const updated = await departureRepository.update(id, data, { requireNoSeats: cancelling });
    if (!updated) throw cancelling ? await seatsConflictOrNotFound(id) : notFound();
    return updated;
  },

  async setActive(id, isActive) {
    const updated = await departureRepository.update(id, { isActive });
    if (!updated) throw notFound();
    return updated;
  },

  async setStatus(id, status) {
    if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new AppError("El id debe ser un UUID válido", 400);
    }
    const cancelling = status === "cancelled";
    const updated = await departureRepository.update(id, { status }, { requireNoSeats: cancelling });
    if (!updated) throw cancelling ? await seatsConflictOrNotFound(id) : notFound();
    return updated;
  },

  async remove(id) {
    const removed = await departureRepository.softDelete(id);
    if (!removed) throw await seatsConflictOrNotFound(id);
    return removed;
  },

  async restore(id) {
    const restored = await departureRepository.restore(id);
    if (!restored) throw new AppError("Salida eliminada no encontrada", 404);
    return restored;
  }
};

/**
 * Marca como terminadas las salidas cuyo fin ya pasó ('scheduled'/'full' -> 'completed') y sus
 * reservas confirmadas ('confirmed' -> 'completed'). Cada paso es un único UPDATE atómico; las
 * reservas 'pending_payment' no se tocan (las caduca schedulePaymentExpiration).
 */
export async function completeFinishedDepartures() {
  const departures = await departureRepository.completeFinished();
  const bookings = await bookingRepository.completeFinished();
  return { departures, bookings };
}

/** Ejecuta completeFinishedDepartures al arrancar y después cada 5 minutos. */
export function scheduleDepartureCompletion() {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    completeFinishedDepartures()
      .then(({ departures, bookings }) => {
        if (departures || bookings) console.log(`Salidas terminadas: ${departures}. Reservas completadas: ${bookings}`);
      })
      .catch((error) => console.error("No se pudieron completar las salidas terminadas:", error.message))
      .finally(() => {
        running = false;
      });
  };

  void run();
  setInterval(run, 5 * 60 * 1000).unref();
}
