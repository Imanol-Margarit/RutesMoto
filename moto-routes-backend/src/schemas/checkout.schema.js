import { z } from "zod";
import { UNKNOWN_FIELDS_MESSAGE } from "./common.schema.js";

// Solo se paga con tarjeta a través de Stripe.
export const PAYMENT_METHODS = ["card"];

// El carrito, el usuario y los importes salen del servidor: en el body solo va el método de pago (opcional).
export const checkoutSchema = z
  .object({
    paymentMethod: z
      .enum(PAYMENT_METHODS, { errorMap: () => ({ message: `El método de pago debe ser: ${PAYMENT_METHODS.join(", ")}` }) })
      .optional()
      .default("card")
  })
  .strict(UNKNOWN_FIELDS_MESSAGE)
  .optional()
  .default({});
