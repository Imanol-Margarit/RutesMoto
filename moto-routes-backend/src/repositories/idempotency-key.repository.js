import { pool } from "../config/db.js";
import { idempotencyKeyModel } from "../models/idempotency-key.model.js";

const TABLE = idempotencyKeyModel.table;

export const idempotencyKeyRepository = {
  /**
   * Reserva la clave en estado 'processing'. Gracias a la UNIQUE (user_id, idempotency_key)
   * solo una petición puede conseguirlo: devuelve true si es la primera, false si ya existía.
   * Va fuera de la transacción del carrito (autocommit) para que una petición duplicada
   * que llegue a la vez la vea al momento.
   */
  async reserve({ userId, key, endpoint, requestHash }, client = pool) {
    const { rowCount } = await client.query(
      `INSERT INTO ${TABLE} (user_id, idempotency_key, endpoint, request_hash)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, idempotency_key) DO NOTHING`,
      [userId, key, endpoint, requestHash]
    );
    return rowCount > 0;
  },

  async find(userId, key, client = pool) {
    const { rows } = await client.query(
      `SELECT endpoint, request_hash AS "requestHash", status, status_code AS "statusCode",
              response_body AS "responseBody", expires_at < NOW() AS expired
       FROM ${TABLE} WHERE user_id = $1 AND idempotency_key = $2`,
      [userId, key]
    );
    return rows[0] ?? null;
  },

  /** Guarda la respuesta de la primera ejecución para devolverla en los reintentos. */
  async complete(userId, key, statusCode, responseBody, client = pool) {
    await client.query(
      `UPDATE ${TABLE} SET status = 'completed', status_code = $3, response_body = $4, updated_at = NOW()
       WHERE user_id = $1 AND idempotency_key = $2`,
      [userId, key, statusCode, JSON.stringify(responseBody)]
    );
  },

  /** Libera la clave (error 5xx o clave caducada) para que se pueda volver a usar. */
  async remove(userId, key, client = pool) {
    await client.query(`DELETE FROM ${TABLE} WHERE user_id = $1 AND idempotency_key = $2`, [userId, key]);
  },

  /** Borra las claves caducadas (más de 24 h). Devuelve cuántas. */
  async deleteExpired(client = pool) {
    const { rowCount } = await client.query(`DELETE FROM ${TABLE} WHERE expires_at < NOW()`);
    return rowCount;
  }
};
