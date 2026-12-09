import { pool } from "../config/db.js";
import { cartItemModel, cartModel } from "../models/cart.model.js";
import { BASE_CONDITIONS, BASE_FROM } from "./shop.repository.js";

// Una salida se puede reservar si está programada, activa, no borrada, es futura y su ruta sigue visible en la tienda.
export const BOOKABLE_DEPARTURE = `
  d.deleted_at IS NULL AND d.is_active = TRUE AND d.status = 'scheduled' AND d.start_datetime > NOW()
`;

export const cartRepository = {
  /** Carrito activo del usuario (o null). */
  async findActiveByUser(userId, client = pool) {
    const { rows } = await client.query(
      `SELECT id AS "_id", status, version, created_at AS "createdAt", updated_at AS "updatedAt"
       FROM ${cartModel.table}
       WHERE user_id = $1 AND status = 'active' AND deleted_at IS NULL`,
      [userId]
    );
    return rows[0] ?? null;
  },

  /** Devuelve el carrito activo y, si no existe, lo crea (ON CONFLICT por si llegan dos peticiones a la vez). */
  async findOrCreateActive(userId, client = pool) {
    await client.query(
      `INSERT INTO ${cartModel.table} (user_id) VALUES ($1)
       ON CONFLICT (user_id) WHERE status = 'active' AND deleted_at IS NULL DO NOTHING`,
      [userId]
    );
    return this.findActiveByUser(userId, client);
  },

  /**
   * Bloqueo optimista: sube la versión del carrito solo si sigue siendo la que espera el cliente.
   * Comprobar e incrementar es una sola sentencia (atómica), y además deja la fila del carrito
   * bloqueada hasta el final de la transacción: otra escritura sobre el mismo carrito espera.
   * - expectedVersion = null: no se comprueba (añadir desde el detalle), solo se incrementa.
   * Devuelve la nueva versión, o null si la versión no coincidía (alguien cambió el carrito antes).
   */
  async bumpVersion(cartId, expectedVersion, client = pool) {
    const { rows } = await client.query(
      `UPDATE ${cartModel.table} SET version = version + 1, updated_at = NOW()
       WHERE id = $1 AND ($2::int IS NULL OR version = $2::int)
       RETURNING version`,
      [cartId, expectedVersion ?? null]
    );
    return rows[0]?.version ?? null;
  },

  /**
   * Líneas del carrito con los datos de la salida y de la ruta.
   * "bookable" indica si la salida (y su ruta) se siguen pudiendo reservar ahora mismo.
   */
  async findItems(cartId, client = pool) {
    const { rows } = await client.query(
      `SELECT ci.id AS "_id", ci.quantity, ci.created_at AS "addedAt",
              d.id AS "departureId", d.start_datetime AS "startDatetime", d.end_datetime AS "endDatetime",
              d.price, d.capacity, d.booked_participants AS "bookedParticipants",
              d.reserved_participants AS "reservedParticipants",
              r.id AS "routeId", r.title AS "routeTitle", r.slug AS "routeSlug",
              img.image_url AS "imageUrl", img.alt_text AS "imageAlt",
              (${BOOKABLE_DEPARTURE} AND ${BASE_CONDITIONS.join(" AND ")}) AS bookable
       ${BASE_FROM}
       JOIN departures AS d ON d.ruta_id = r.id
       JOIN ${cartItemModel.table} AS ci ON ci.departure_id = d.id
       LEFT JOIN LATERAL (
         SELECT i.image_url, i.alt_text FROM rutas_images AS i
         WHERE i.ruta_id = r.id AND i.deleted_at IS NULL
         ORDER BY i.is_primary DESC, i.sort_order ASC
         LIMIT 1
       ) AS img ON TRUE
       WHERE ci.cart_id = $1 AND ci.deleted_at IS NULL
       ORDER BY ci.created_at ASC`,
      [cartId]
    );
    return rows;
  },

  async findItemById(cartId, itemId, client = pool) {
    const { rows } = await client.query(
      `SELECT ci.id AS "_id", ci.quantity, ci.departure_id AS "departureId", d.ruta_id AS "routeId"
       FROM ${cartItemModel.table} AS ci
       JOIN departures AS d ON d.id = ci.departure_id
       WHERE ci.cart_id = $1 AND ci.id = $2 AND ci.deleted_at IS NULL`,
      [cartId, itemId]
    );
    return rows[0] ?? null;
  },

  async findItemByDeparture(cartId, departureId, client = pool) {
    const { rows } = await client.query(
      `SELECT id AS "_id", quantity FROM ${cartItemModel.table}
       WHERE cart_id = $1 AND departure_id = $2 AND deleted_at IS NULL`,
      [cartId, departureId]
    );
    return rows[0] ?? null;
  },

  /**
   * Salida reservable con sus plazas libres (o null si no existe o ya no se puede reservar).
   * FOR UPDATE de la salida: bloquea la fila mientras dura la transacción para que dos
   * peticiones a la vez no cuenten las mismas plazas libres.
   */
  async findBookableDeparture(departureId, client = pool) {
    const { rows } = await client.query(
      `SELECT d.id AS "_id", d.ruta_id AS "routeId", d.price,
              (d.capacity - d.booked_participants - d.reserved_participants)::int AS "seatsLeft"
       ${BASE_FROM}
       JOIN departures AS d ON d.ruta_id = r.id
       WHERE d.id = $1 AND ${BOOKABLE_DEPARTURE} AND ${BASE_CONDITIONS.join(" AND ")}
       FOR UPDATE OF d`,
      [departureId]
    );
    return rows[0] ?? null;
  },

  /**
   * Añade la salida al carrito. Si ya estaba, no duplica la línea: suma la cantidad (qty++).
   * Devuelve { id, quantity, inserted }.
   */
  async upsertItem(cartId, departureId, quantity, client = pool) {
    const { rows } = await client.query(
      `INSERT INTO ${cartItemModel.table} (cart_id, departure_id, quantity) VALUES ($1, $2, $3)
       ON CONFLICT (cart_id, departure_id) WHERE deleted_at IS NULL
       DO UPDATE SET quantity = ${cartItemModel.table}.quantity + EXCLUDED.quantity, updated_at = NOW()
       RETURNING id AS "_id", quantity, (xmax = 0) AS inserted`,
      [cartId, departureId, quantity]
    );
    return rows[0];
  },

  async updateItem(itemId, { departureId, quantity }, client = pool) {
    const { rows } = await client.query(
      `UPDATE ${cartItemModel.table} SET departure_id = $2, quantity = $3, updated_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING id AS "_id"`,
      [itemId, departureId, quantity]
    );
    return rows[0] ?? null;
  },

  /** Quita una línea (soft delete). */
  async removeItem(cartId, itemId, client = pool) {
    const { rowCount } = await client.query(
      `UPDATE ${cartItemModel.table} SET deleted_at = NOW(), updated_at = NOW()
       WHERE cart_id = $1 AND id = $2 AND deleted_at IS NULL`,
      [cartId, itemId]
    );
    return rowCount > 0;
  },

  /** Checkout: el carrito deja de ser el activo (ya es un pedido). */
  async markConverted(cartId, client = pool) {
    await client.query(
      `UPDATE ${cartModel.table} SET status = 'converted', updated_at = NOW() WHERE id = $1`,
      [cartId]
    );
  },

  /** Vacía el carrito (soft delete de todas sus líneas). */
  async clear(cartId, client = pool) {
    const { rowCount } = await client.query(
      `UPDATE ${cartItemModel.table} SET deleted_at = NOW(), updated_at = NOW()
       WHERE cart_id = $1 AND deleted_at IS NULL`,
      [cartId]
    );
    return rowCount;
  }
};
