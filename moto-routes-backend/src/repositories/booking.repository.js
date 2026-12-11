import { pool } from "../config/db.js";
import { bookingModel } from "../models/booking.model.js";
import { escapeLike } from "../utils/list-filters.js";

// Reserva con su pedido, salida, ruta (con imagen principal) y cliente.
const SELECT_BOOKING = `
  SELECT b.id AS "_id", b.booking_code AS "bookingCode", b.quantity, b.amount, b.status,
         b.expires_at AS "expiresAt", b.created_at AS "createdAt",
         json_build_object('_id', o.id, 'orderNumber', o.order_number, 'status', o.status) AS "order",
         json_build_object('_id', d.id, 'sku', d.sku,
                           'startDatetime', d.start_datetime, 'endDatetime', d.end_datetime) AS departure,
         json_build_object('_id', r.id, 'title', r.title, 'slug', r.slug,
                           'image', CASE WHEN img.image_url IS NULL THEN NULL
                                         ELSE json_build_object('url', img.image_url, 'alt', img.alt_text) END) AS route,
         json_build_object('_id', u.id, 'firstName', u.first_name, 'lastName', u.last_name, 'email', u.email) AS "user"
  FROM ${bookingModel.table} AS b
  JOIN orders AS o ON o.id = b.order_id
  JOIN departures AS d ON d.id = b.departure_id
  JOIN rutas AS r ON r.id = d.ruta_id
  JOIN users AS u ON u.id = b.user_id
  LEFT JOIN LATERAL (
    SELECT i.image_url, i.alt_text FROM rutas_images AS i
    WHERE i.ruta_id = r.id AND i.deleted_at IS NULL
    ORDER BY i.is_primary DESC, i.sort_order ASC
    LIMIT 1
  ) AS img ON TRUE`;

const toBooking = (row) => ({ ...row, amount: Number(row.amount) });

export const bookingRepository = {
  async create(
    { bookingCode, orderId, orderItemId, userId, departureId, quantity, amount, status = "pending_payment", expiresAt = null },
    client = pool
  ) {
    const { rows } = await client.query(
      `INSERT INTO ${bookingModel.table}
         (booking_code, order_id, order_item_id, user_id, departure_id, quantity, amount, status, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id AS "_id", booking_code AS "bookingCode"`,
      [bookingCode, orderId, orderItemId, userId, departureId, quantity, amount, status, expiresAt]
    );
    return rows[0];
  },

  /**
   * Reservas de un pedido en un estado, ordenadas por salida (mismo orden de bloqueo
   * de departures en todos los flujos, para evitar deadlocks). expired: si el plazo ya venció.
   */
  async findByOrder(orderId, status, client = pool) {
    const { rows } = await client.query(
      `SELECT id AS "_id", departure_id AS "departureId", quantity,
              (expires_at IS NOT NULL AND expires_at < NOW()) AS expired
       FROM ${bookingModel.table}
       WHERE order_id = $1 AND status = $2 AND deleted_at IS NULL
       ORDER BY departure_id`,
      [orderId, status]
    );
    return rows;
  },

  /** Cambia de estado todas las reservas de un pedido que estén en fromStatus. */
  async updateStatusByOrder(orderId, fromStatus, toStatus, client = pool) {
    await client.query(
      `UPDATE ${bookingModel.table} SET status = $3, updated_at = NOW()
       WHERE order_id = $1 AND status = $2 AND deleted_at IS NULL`,
      [orderId, fromStatus, toStatus]
    );
  },

  /** Reservas confirmadas cuya salida ya terminó -> 'completed'. Devuelve cuántas. */
  async completeFinished(client = pool) {
    const { rowCount } = await client.query(
      `UPDATE ${bookingModel.table} AS b SET status = 'completed', updated_at = NOW()
       FROM departures AS d
       WHERE d.id = b.departure_id AND b.status = 'confirmed'
         AND d.end_datetime <= NOW() AND b.deleted_at IS NULL`
    );
    return rowCount;
  },

  /** Reservas de un usuario, las más recientes primero. */
  async findByUser(userId) {
    const { rows } = await pool.query(
      `${SELECT_BOOKING}
       WHERE b.user_id = $1 AND b.deleted_at IS NULL
       ORDER BY b.created_at DESC`,
      [userId]
    );
    return rows.map(toBooking);
  },

  /**
   * Reservas del panel. Filtros: status y search (localizador, pedido, cliente o ruta).
   * hostUserId: si llega (rol host), solo las reservas de sus rutas (rutas.host_id -> hosts.user_id).
   */
  async findAll(filters = {}, { hostUserId = null } = {}) {
    const params = [];
    const add = (value) => {
      params.push(value);
      return `$${params.length}`;
    };
    const where = ["b.deleted_at IS NULL"];
    if (hostUserId) where.push(`r.host_id IN (SELECT h.id FROM hosts AS h WHERE h.user_id = ${add(hostUserId)})`);
    if (filters.status !== undefined) where.push(`b.status = ${add(filters.status)}`);
    if (filters.search) {
      const pattern = add(`%${escapeLike(filters.search)}%`);
      where.push(`(b.booking_code ILIKE ${pattern} OR o.order_number ILIKE ${pattern}
                   OR u.email ILIKE ${pattern} OR (u.first_name || ' ' || u.last_name) ILIKE ${pattern}
                   OR r.title ILIKE ${pattern})`);
    }
    const { rows } = await pool.query(
      `${SELECT_BOOKING} WHERE ${where.join(" AND ")} ORDER BY b.created_at DESC`,
      params
    );
    return rows.map(toBooking);
  }
};
