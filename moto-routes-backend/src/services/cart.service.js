import { pool, withTransaction } from "../config/db.js";
import { cartRepository } from "../repositories/cart.repository.js";
import { AppError } from "../utils/app-error.js";

/*
 * Lógica de negocio del carrito. El backend calcula SIEMPRE precios y totales:
 * el frontend solo envía la salida (departureId) y la cantidad.
 *
 * Concurrencia:
 *  - Carrito -> bloqueo OPTIMISTA con carts.version. Cambiar, quitar y vaciar exigen la versión
 *    que está viendo el cliente (cabecera If-Match); si otro cambio llegó antes, 409.
 *  - Plazas de una salida -> bloqueo PESIMISTA (SELECT ... FOR UPDATE en findBookableDeparture).
 *  - Orden de bloqueo siempre igual (primero el carrito, después la salida) para evitar deadlocks.
 * Idempotencia: POST /cart/items pasa por el middleware de idempotency_keys.
 *
 * Preparado para el checkout futuro (no implementado todavía):
 *   1. carrito 'active' -> order (status 'converted')
 *   2. cada línea -> order_items (con el precio de ese momento)
 *   3. procesar el pago (payments)
 *   4. generar bookings
 *   5. sumar las plazas a departures.booked_participants (disponibilidad), con FOR UPDATE
 */

const round2 = (value) => Math.round(value * 100) / 100;

const plazas = (n) => `${n} ${n === 1 ? "plaza" : "plazas"}`;

const VERSION_CONFLICT = "Tu carrito ha cambiado (quizá desde otra pestaña). Lo hemos recargado: revísalo e inténtalo de nuevo";

/** Una línea del carrito con su subtotal y si se puede reservar todavía. */
function toCartItem(row) {
  const unitPrice = Number(row.price);
  const seatsLeft = Math.max(0, row.capacity - row.bookedParticipants);
  const available = row.bookable && row.quantity <= seatsLeft;

  return {
    _id: row._id,
    quantity: row.quantity,
    unitPrice,
    subtotal: round2(unitPrice * row.quantity),
    available,
    seatsLeft,
    addedAt: row.addedAt,
    departure: { _id: row.departureId, startDatetime: row.startDatetime, endDatetime: row.endDatetime },
    route: {
      _id: row.routeId,
      title: row.routeTitle,
      slug: row.routeSlug,
      image: row.imageUrl ? { url: row.imageUrl, alt: row.imageAlt } : null
    }
  };
}

/** Carrito completo con los totales recalculados. Las líneas no disponibles no suman al total. */
function buildCart(cart, rows) {
  const items = rows.map(toCartItem);
  const availableItems = items.filter((item) => item.available);

  return {
    _id: cart?._id ?? null,
    status: cart?.status ?? "active",
    // Sin carrito todavía: versión 0 (el primer POST lo crea con versión 1 y la sube).
    version: cart?.version ?? 0,
    items,
    summary: {
      lines: items.length,
      totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
      total: round2(availableItems.reduce((sum, item) => sum + item.subtotal, 0)),
      currency: "EUR",
      unavailableItems: items.length - availableItems.length
    }
  };
}

async function loadCart(userId, client = pool) {
  const cart = await cartRepository.findActiveByUser(userId, client);
  if (!cart) return buildCart(null, []);
  return buildCart(cart, await cartRepository.findItems(cart._id, client));
}

/**
 * Carrito activo + comprobación de versión (bloqueo optimista).
 * Si la versión no coincide, 409 y la transacción hace ROLLBACK: no se cambia nada.
 */
async function lockCartVersion(userId, expectedVersion, client) {
  const cart = await cartRepository.findActiveByUser(userId, client);
  if (!cart) {
    // Sin carrito, la única versión válida es la 0 que devuelve el GET vacío.
    if (expectedVersion !== 0) throw new AppError(VERSION_CONFLICT, 409);
    throw new AppError("Esa línea no está en tu carrito", 404);
  }
  const version = await cartRepository.bumpVersion(cart._id, expectedVersion, client);
  if (version === null) throw new AppError(VERSION_CONFLICT, 409);
  return cart;
}

/** Bloquea la salida (FOR UPDATE) y comprueba que exista, se pueda reservar y tenga plazas suficientes. */
async function requireSeats(departureId, quantity, client) {
  const departure = await cartRepository.findBookableDeparture(departureId, client);
  if (!departure) throw new AppError("La salida no existe o ya no está disponible", 404);
  assertSeats(departure, quantity);
  return departure;
}

function assertSeats(departure, quantity) {
  if (quantity > departure.seatsLeft) {
    throw new AppError(
      departure.seatsLeft === 0
        ? "Esta salida ya no tiene plazas libres"
        : `Solo quedan ${plazas(departure.seatsLeft)} en esta salida`,
      409
    );
  }
}

export const cartService = {
  /** Carrito actual del usuario. Si no tiene, devuelve uno vacío (no lo crea). */
  async get(userId) {
    return loadCart(userId);
  },

  /**
   * Añade una salida. Si ya estaba en el carrito, no duplica: incrementa la cantidad.
   * No pide versión (desde el detalle no se está viendo el carrito), pero sí la sube.
   */
  async addItem(userId, { departureId, quantity }) {
    return withTransaction(async (client) => {
      // 1) Carrito (se crea si no existe) y se bloquea subiendo la versión.
      const cart = await cartRepository.findOrCreateActive(userId, client);
      await cartRepository.bumpVersion(cart._id, null, client);

      // 2) Salida bloqueada con FOR UPDATE: nadie más cuenta estas plazas hasta el COMMIT.
      const departure = await requireSeats(departureId, quantity, client);

      // 3) qty++ si ya estaba. La cantidad final tampoco puede superar las plazas libres.
      const item = await cartRepository.upsertItem(cart._id, departureId, quantity, client);
      assertSeats(departure, item.quantity);

      return { created: item.inserted, cart: await loadCart(userId, client) };
    });
  },

  /**
   * Cambia la cantidad y/o la fecha (otra salida de la misma ruta).
   * Si la nueva salida ya está en el carrito, junta las dos líneas en una.
   */
  async updateItem(userId, itemId, changes, expectedVersion) {
    return withTransaction(async (client) => {
      const cart = await lockCartVersion(userId, expectedVersion, client);
      const item = await cartRepository.findItemById(cart._id, itemId, client);
      if (!item) throw new AppError("Esa línea no está en tu carrito", 404);

      const departureId = (changes.departureId ?? item.departureId).toLowerCase();
      let quantity = changes.quantity ?? item.quantity;
      let targetId = item._id;

      const departure = await cartRepository.findBookableDeparture(departureId, client);
      if (!departure) throw new AppError("La salida no existe o ya no está disponible", 404);

      if (departureId !== item.departureId) {
        if (departure.routeId !== item.routeId) {
          throw new AppError("Solo puedes cambiar a otra fecha de la misma ruta", 400);
        }

        const existing = await cartRepository.findItemByDeparture(cart._id, departureId, client);
        if (existing) {
          quantity += existing.quantity;
          targetId = existing._id;
          await cartRepository.removeItem(cart._id, item._id, client);
        }
      }

      assertSeats(departure, quantity);
      await cartRepository.updateItem(targetId, { departureId, quantity }, client);

      return loadCart(userId, client);
    });
  },

  async removeItem(userId, itemId, expectedVersion) {
    return withTransaction(async (client) => {
      const cart = await lockCartVersion(userId, expectedVersion, client);
      const removed = await cartRepository.removeItem(cart._id, itemId, client);
      if (!removed) throw new AppError("Esa línea no está en tu carrito", 404);
      return loadCart(userId, client);
    });
  },

  async clear(userId, expectedVersion) {
    return withTransaction(async (client) => {
      const cart = await cartRepository.findActiveByUser(userId, client);
      // Sin carrito ya está vacío: nada que comprobar.
      if (cart) {
        await lockCartVersion(userId, expectedVersion, client);
        await cartRepository.clear(cart._id, client);
      }
      return loadCart(userId, client);
    });
  }
};
