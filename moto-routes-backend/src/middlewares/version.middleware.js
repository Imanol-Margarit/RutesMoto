import { AppError } from "../utils/app-error.js";

/**
 * Bloqueo optimista: exige la cabecera If-Match con la versión que está viendo el cliente
 * (la que devuelven las respuestas del carrito en data.version). Acepta 5, "5" o W/"5".
 * La deja en req.expectedVersion. Sin cabecera -> 428 (Precondition Required).
 */
export function requireIfMatch(req, _res, next) {
  const raw = req.get("If-Match");
  if (!raw) {
    return next(new AppError("Falta la cabecera If-Match con la versión del carrito", 428));
  }

  const match = /^(?:W\/)?"?(\d+)"?$/.exec(raw.trim());
  if (!match) {
    return next(new AppError("La cabecera If-Match debe ser la versión del carrito (un número)", 400));
  }

  req.expectedVersion = Number(match[1]);
  return next();
}
