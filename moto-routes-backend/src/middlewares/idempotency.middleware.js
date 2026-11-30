import { createHash } from "node:crypto";
import { idempotencyKeyRepository } from "../repositories/idempotency-key.repository.js";
import { AppError } from "../utils/app-error.js";

const KEY_FORMAT = /^[A-Za-z0-9_-]{8,100}$/;

const hashRequest = (req) =>
  createHash("sha256").update(`${req.method} ${req.originalUrl} ${JSON.stringify(req.body ?? {})}`).digest("hex");

/**
 * Idempotencia con la cabecera Idempotency-Key (va después de authenticate y validate).
 * - Clave nueva: se reserva ('processing'), se ejecuta la ruta y se guarda su respuesta.
 * - Misma clave y mismo body: NO se ejecuta otra vez; se devuelve la respuesta guardada.
 * - Misma clave y otro body: 422.
 * - Misma clave y la primera petición aún no ha terminado: 409.
 * Si la ruta falla con 5xx, la clave se libera para poder reintentar.
 */
export function idempotent(req, res, next) {
  const key = req.get("Idempotency-Key");
  if (!key) return next(new AppError("Falta la cabecera Idempotency-Key", 400));
  if (!KEY_FORMAT.test(key)) {
    return next(new AppError("La cabecera Idempotency-Key debe tener entre 8 y 100 letras, números, - o _", 400));
  }

  const userId = req.user.id;
  const endpoint = `${req.method} ${req.baseUrl}${req.route?.path ?? ""}`;
  const requestHash = hashRequest(req);

  const run = async () => {
    let reserved = await idempotencyKeyRepository.reserve({ userId, key, endpoint, requestHash });

    if (!reserved) {
      const stored = await idempotencyKeyRepository.find(userId, key);

      // Caducada (o borrada justo ahora): se libera y se trata como nueva.
      if (!stored || stored.expired) {
        await idempotencyKeyRepository.remove(userId, key);
        reserved = await idempotencyKeyRepository.reserve({ userId, key, endpoint, requestHash });
        if (!reserved) throw new AppError("La petición original aún se está procesando", 409);
      } else if (stored.requestHash !== requestHash || stored.endpoint !== endpoint) {
        throw new AppError("Esa Idempotency-Key ya se usó con otra petición distinta", 422);
      } else if (stored.status === "processing") {
        throw new AppError("La petición original aún se está procesando. Inténtalo en unos segundos", 409);
      } else {
        // Reintento: misma respuesta que la primera vez, sin repetir la operación.
        res.set("Idempotent-Replayed", "true");
        return res.status(stored.statusCode).json(stored.responseBody);
      }
    }

    // Primera vez: se intercepta res.json para guardar la respuesta ANTES de enviarla
    // (así un reintento que llegue justo después ya la encuentra 'completed').
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      const save =
        res.statusCode >= 500
          ? idempotencyKeyRepository.remove(userId, key)
          : idempotencyKeyRepository.complete(userId, key, res.statusCode, body);
      save
        .catch((error) => console.error("No se pudo guardar la Idempotency-Key:", error))
        .finally(() => originalJson(body));
      return res;
    };

    return next();
  };

  run().catch(next);
}

/** Borra las claves caducadas ahora y después cada hora. */
export function scheduleIdempotencyCleanup() {
  const cleanup = () =>
    idempotencyKeyRepository
      .deleteExpired()
      .catch((error) => console.error("No se pudieron borrar las Idempotency-Keys caducadas:", error.message));

  void cleanup();
  setInterval(cleanup, 60 * 60 * 1000).unref();
}
