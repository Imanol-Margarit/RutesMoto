import { escapeLike } from "../utils/list-filters.js";
import { pool } from "../config/db.js";
import { departureModel } from "../models/departure.model.js";
import { toColumns } from "../utils/sql.util.js";
import { BASE_CONDITIONS, BASE_FROM } from "./shop.repository.js";
import { BOOKABLE_DEPARTURE } from "./cart.repository.js";

// Populate (con JOIN/subconsulta): la ruta a la que pertenece la salida.
const SELECT_DEPARTURE = `
  SELECT t.id AS "_id", t.ruta_id AS "routeId", t.slug, t.sku,
         t.start_datetime AS "startDatetime", t.end_datetime AS "endDatetime",
         t.capacity, t.booked_participants AS "bookedParticipants",
         t.reserved_participants AS "reservedParticipants", t.price,
         t.status, t.is_active AS "isActive",
         t.created_at AS "createdAt", t.updated_at AS "updatedAt", t.deleted_at AS "deletedAt",
         (SELECT json_build_object('_id', r.id, 'title', r.title, 'slug', r.slug)
          FROM rutas AS r WHERE r.id = t.ruta_id) AS route
  FROM ${departureModel.table} AS t`;

// Sin plazas vendidas ni apartadas: condición para borrar o cancelar una salida.
const NO_SEATS = "booked_participants = 0 AND reserved_participants = 0";

const toDeparture = (row) => (row ? { ...row, price: Number(row.price) } : null);

export const departureRepository = {
  async findAll(filters = {}) {
    const params = [];
    const add = (value) => {
      params.push(value);
      return `$${params.length}`;
    };
    const where = ["t.deleted_at IS NULL"];
    if (typeof filters.isActive === "boolean") where.push(`t.is_active = ${add(filters.isActive)}`);
    if (filters.search) {
      const pattern = add(`%${escapeLike(filters.search)}%`);
      where.push(`(t.sku ILIKE ${pattern} OR t.slug ILIKE ${pattern})`);
    }
    if (filters.status !== undefined) where.push(`t.status = ${add(filters.status)}`);
    if (filters.routeId !== undefined) where.push(`t.ruta_id = ${add(filters.routeId)}`);
    if (filters.priceMin !== undefined) where.push(`t.price >= ${add(filters.priceMin)}`);
    if (filters.priceMax !== undefined) where.push(`t.price <= ${add(filters.priceMax)}`);
    const { rows } = await pool.query(`${SELECT_DEPARTURE} WHERE ${where.join(" AND ")} ORDER BY t.start_datetime ASC`, params);
    return rows.map(toDeparture);
  },

  async findDeleted() {
    const { rows } = await pool.query(
      `${SELECT_DEPARTURE} WHERE t.deleted_at IS NOT NULL ORDER BY t.deleted_at DESC`
    );
    return rows.map(toDeparture);
  },

  // Salidas que aún no han terminado (no canceladas y con fin posterior a ahora).
  async hasOpenForRoute(routeId) {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM departures WHERE ruta_id = $1 AND deleted_at IS NULL
       AND status <> 'cancelled' AND end_datetime > NOW() LIMIT 1`,
      [routeId]
    );
    return rowCount > 0;
  },

  async findById(id) {
    const { rows } = await pool.query(`${SELECT_DEPARTURE} WHERE t.id = $1 AND t.deleted_at IS NULL`, [id]);
    return toDeparture(rows[0]);
  },

  async findBySku(sku) {
    const { rows } = await pool.query(`${SELECT_DEPARTURE} WHERE t.sku = $1 AND t.deleted_at IS NULL`, [sku]);
    return toDeparture(rows[0]);
  },

  async findBySlug(slug) {
    const { rows } = await pool.query(`${SELECT_DEPARTURE} WHERE t.slug = $1 AND t.deleted_at IS NULL`, [slug]);
    return toDeparture(rows[0]);
  },

  async findAnyById(id) {
    const { rows } = await pool.query(`${SELECT_DEPARTURE} WHERE t.id = $1`, [id]);
    return toDeparture(rows[0]);
  },

  async slugExists(slug, excludeId = null) {
    const { rowCount } = excludeId
      ? await pool.query("SELECT 1 FROM departures WHERE slug = $1 AND id <> $2 LIMIT 1", [slug, excludeId])
      : await pool.query("SELECT 1 FROM departures WHERE slug = $1 LIMIT 1", [slug]);
    return rowCount > 0;
  },

  async create(data) {
    const { names, values } = toColumns(departureModel.columns, data);
    const { rows } = await pool.query(
      `INSERT INTO departures (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
      values
    );
    return departureRepository.findAnyById(rows[0].id);
  },

  /**
   * Actualiza la salida. Con { requireNoSeats: true } solo lo hace si no tiene plazas vendidas
   * ni apartadas (en el mismo UPDATE, sin carreras con un checkout); si no, devuelve null.
   */
  async update(id, data, { requireNoSeats = false } = {}) {
    const { names, values } = toColumns(departureModel.columns, data);
    if (names.length === 0) return departureRepository.findById(id);

    const sets = names.map((name, i) => `${name} = $${i + 1}`).join(", ");
    const { rowCount } = await pool.query(
      `UPDATE departures SET ${sets}, updated_at = NOW()
       WHERE id = $${names.length + 1} AND deleted_at IS NULL${requireNoSeats ? ` AND ${NO_SEATS}` : ""}`,
      [...values, id]
    );
    return rowCount ? departureRepository.findAnyById(id) : null;
  },

  /** Borrado lógico: solo si no tiene plazas vendidas ni apartadas (si no, devuelve null). */
  async softDelete(id) {
    const { rowCount } = await pool.query(
      `UPDATE departures SET deleted_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL AND ${NO_SEATS}`,
      [id]
    );
    return rowCount ? departureRepository.findAnyById(id) : null;
  },

  /*
   * Plazas: SIEMPRE con una sola sentencia atómica (comprobar y cambiar a la vez), nunca
   * leer -> validar -> guardar. Si dos checkouts llegan a la vez, PostgreSQL bloquea la fila
   * en el UPDATE y el segundo vuelve a evaluar el WHERE con los valores ya cambiados.
   * Libres = capacity - booked_participants - reserved_participants.
   * La restricción chk_departure_availability es la última barrera contra el overbooking.
   */

  /**
   * Checkout: aparta plazas si la salida (y su ruta) se puede reservar y hay sitio.
   * Devuelve { _id, price } o null si no se pudo (no reservable o sin plazas suficientes).
   */
  async reserveSeats(departureId, quantity, client = pool) {
    const { rows } = await client.query(
      `UPDATE departures AS d
       SET reserved_participants = d.reserved_participants + $2, updated_at = NOW()
       WHERE d.id = $1 AND ${BOOKABLE_DEPARTURE}
         AND d.capacity - d.booked_participants - d.reserved_participants >= $2
         AND EXISTS (SELECT 1 ${BASE_FROM} WHERE r.id = d.ruta_id AND ${BASE_CONDITIONS.join(" AND ")})
       RETURNING d.id AS "_id", d.price`,
      [departureId, quantity]
    );
    return rows[0] ? { ...rows[0], price: Number(rows[0].price) } : null;
  },

  /**
   * Pago confirmado: las plazas apartadas pasan a vendidas y, si se llena, la salida queda 'full'.
   * (En el SET, PostgreSQL usa los valores de antes del UPDATE.) Devuelve false si no había tantas
   * apartadas o si la salida se ha borrado (el pago se rechaza y, si Stripe ya cobró, se devuelve).
   */
  async confirmSeats(departureId, quantity, client = pool) {
    const { rowCount } = await client.query(
      `UPDATE departures
       SET booked_participants = booked_participants + $2,
           reserved_participants = reserved_participants - $2,
           status = CASE WHEN booked_participants + $2 >= capacity AND status = 'scheduled' THEN 'full' ELSE status END,
           updated_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL AND reserved_participants >= $2`,
      [departureId, quantity]
    );
    return rowCount > 0;
  },

  /** Pago caducado o fallido: libera las plazas apartadas (nunca por debajo de 0). */
  async releaseSeats(departureId, quantity, client = pool) {
    await client.query(
      `UPDATE departures
       SET reserved_participants = GREATEST(reserved_participants - $2, 0), updated_at = NOW()
       WHERE id = $1`,
      [departureId, quantity]
    );
  },

  /** Salidas terminadas (fin pasado) que seguían 'scheduled' o 'full' -> 'completed'. Devuelve cuántas. */
  async completeFinished(client = pool) {
    const { rowCount } = await client.query(
      `UPDATE departures SET status = 'completed', updated_at = NOW()
       WHERE status IN ('scheduled', 'full') AND end_datetime <= NOW() AND deleted_at IS NULL`
    );
    return rowCount;
  },

  /** Solo para explicar por qué falló reserveSeats (no se usa para validar). */
  async findSeatsInfo(departureId, client = pool) {
    const { rows } = await client.query(
      `SELECT d.id AS "_id",
              (d.capacity - d.booked_participants - d.reserved_participants)::int AS "seatsLeft",
              (${BOOKABLE_DEPARTURE}) AS bookable
       FROM departures AS d WHERE d.id = $1`,
      [departureId]
    );
    return rows[0] ?? null;
  },

  async restore(id) {
    const { rowCount } = await pool.query(
      "UPDATE departures SET deleted_at = NULL, updated_at = NOW() WHERE id = $1 AND deleted_at IS NOT NULL",
      [id]
    );
    return rowCount ? departureRepository.findAnyById(id) : null;
  }
};
