import pg from "pg";

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL es obligatoria");
}

export const pool = new Pool({ connectionString });

/** Ejecuta varias consultas en una misma transacción. */
export async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Errores transitorios: repetir la transacción entera suele funcionar.
// 40001 serialization_failure, 40P01 deadlock_detected, 55P03 lock_not_available,
// 08xxx / 57P01 conexión perdida o servidor reiniciándose.
const TRANSIENT_CODES = new Set(["40001", "40P01", "55P03", "57P01", "08000", "08003", "08006"]);
const TRANSIENT_NETWORK = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE"]);

export const isTransientDbError = (error) =>
  TRANSIENT_CODES.has(error?.code) || TRANSIENT_NETWORK.has(error?.code);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * withTransaction con reintentos para errores transitorios: máximo 3 reintentos
 * con backoff exponencial (100, 200, 400 ms + un poco de azar para no chocar otra vez).
 * El callback debe poder repetirse entero: cada intento es una transacción nueva.
 */
export async function withRetryTransaction(callback, { retries = 3, baseDelayMs = 100 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await withTransaction(callback);
    } catch (error) {
      if (attempt >= retries || !isTransientDbError(error)) throw error;
      const delay = baseDelayMs * 2 ** attempt + Math.floor(Math.random() * baseDelayMs);
      console.warn(`Transacción reintentada (${attempt + 1}/${retries}) por error transitorio ${error.code}`);
      await sleep(delay);
    }
  }
}

export async function connectDB() {
  await pool.query("SELECT 1");
  console.log("PostgreSQL conectado");
}

export async function closeDB() {
  await pool.end();
}
