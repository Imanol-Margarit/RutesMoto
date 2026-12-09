import { Router } from "express";
import { checkoutController } from "../controllers/checkout.controller.js";
import { validate } from "../middlewares/validation.middleware.js";
import { authenticate } from "../middlewares/authentication.middleware.js";
import { requireIfMatch } from "../middlewares/version.middleware.js";
import { idempotent } from "../middlewares/idempotency.middleware.js";
import { checkoutSchema } from "../schemas/checkout.schema.js";

const router = Router();

/**
 * @swagger
 * /api/checkout:
 *   post:
 *     summary: Convertir el carrito activo en un pedido pendiente de pago
 *     description: |
 *       En una transacción: aparta las plazas de cada salida de forma atómica (sin overbooking),
 *       crea el pedido 'pending', sus líneas, el pago 'pending' y las reservas 'pending_payment'
 *       con expiresAt (PAYMENT_HOLD_MINUTES, 15 por defecto). Después hay que pagar con
 *       POST /api/payments/{orderId}/confirm; si no, caduca y se liberan las plazas.
 *       Exige If-Match con la versión del carrito (data.version) e Idempotency-Key.
 *     tags: [Checkout]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - $ref: '#/components/parameters/IfMatch'
 *       - $ref: '#/components/parameters/IdempotencyKey'
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               paymentMethod: { type: string, enum: [card], default: card }
 *     responses:
 *       201:
 *         description: "Pedido pendiente: { _id, orderNumber, status, totalAmount, expiresAt, payment, items[] (con bookingCode) }"
 *       400:
 *         description: Carrito vacío o datos no válidos
 *       401:
 *         description: Sin sesión
 *       409:
 *         description: Sin plazas suficientes o salida no disponible, el carrito ha cambiado (versión antigua) o la misma Idempotency-Key aún se está procesando
 *       422:
 *         description: Idempotency-Key ya usada con otro body
 *       428:
 *         description: Falta la cabecera If-Match
 */
router.post("/", authenticate, validate(checkoutSchema), requireIfMatch, idempotent, checkoutController.checkout);

export default router;
