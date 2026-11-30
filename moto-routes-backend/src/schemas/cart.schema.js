import { z } from "zod";
import { UNKNOWN_FIELDS_MESSAGE, requiredNumber, requiredUuid } from "./common.schema.js";

// Máximo de plazas por línea (el límite real lo ponen las plazas libres de la salida).
export const MAX_QUANTITY = 20;

const quantity = requiredNumber("La cantidad", { min: 1, max: MAX_QUANTITY, int: true });

// El carrito sale de la sesión (req.user): en el body solo va la salida y la cantidad. Nunca precios.
export const addCartItemSchema = z
  .object({
    departureId: requiredUuid("La salida"),
    quantity: quantity.optional().default(1)
  })
  .strict(UNKNOWN_FIELDS_MESSAGE);

// Cambiar cantidad y/o fecha (otra salida de la misma ruta). Al menos un campo.
export const updateCartItemSchema = z
  .object({
    departureId: requiredUuid("La salida").optional(),
    quantity: quantity.optional()
  })
  .strict(UNKNOWN_FIELDS_MESSAGE)
  .refine((data) => data.departureId !== undefined || data.quantity !== undefined, {
    message: "Debes enviar la cantidad o la salida"
  });
