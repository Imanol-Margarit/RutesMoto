import { Router } from "express";
import { paymentController } from "../controllers/payment.controller.js";
import { validate } from "../middlewares/validation.middleware.js";
import { authenticate } from "../middlewares/authentication.middleware.js";
import { authorizeRoles } from "../middlewares/authorization.middleware.js";
import { idempotent } from "../middlewares/idempotency.middleware.js";
import { uuidParamsSchema } from "../schemas/common.schema.js";

const router = Router();

// Pagos con Stripe: solo clientes (rol user).
router.use(authenticate, authorizeRoles("user"));

/**
 * @swagger
 * /api/payments/{id}/intent:
 *   post:
 *     summary: Preparar el pago con Stripe de un pedido pendiente
 *     description: |
 *       Devuelve el clientSecret del ÚNICO PaymentIntent del pedido: si ya existe se reutiliza
 *       (doble clic, recarga del navegador, reintento); si no, se crea con el total_amount del pedido
 *       y la clave de idempotencia guardada en payments. Si el pedido ya está pagado,
 *       devuelve intentStatus "succeeded" y clientSecret null.
 *     tags: [Pagos]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid }, description: "Id del pedido" }
 *     responses:
 *       200:
 *         description: "{ clientSecret, intentStatus, order }"
 *       403:
 *         description: Solo para el rol user
 *       404:
 *         description: El pedido no existe o no es tuyo
 *       409:
 *         description: El pedido ya no se puede pagar (caducado o cancelado) o el intent no corresponde
 *       502:
 *         description: No se pudo contactar con Stripe
 *       503:
 *         description: Stripe no está configurado (falta STRIPE_SECRET_KEY)
 */
router.post("/:id/intent", validate(uuidParamsSchema, "params"), paymentController.createIntent);

/**
 * @swagger
 * /api/payments/{id}/confirm:
 *   post:
 *     summary: Confirmar el pago de un pedido tras pagar en Stripe
 *     description: |
 *       Consulta el PaymentIntent en Stripe y SOLO si está 'succeeded' confirma: pago y pedido 'paid',
 *       plazas apartadas -> vendidas (la salida queda 'full' si se llena) y reservas 'confirmed'.
 *       Idempotente: si ya estaba pagado, devuelve el pedido sin repetir nada.
 *       Si el plazo de pago venció, cancela el pedido, libera las plazas y DEVUELVE el importe (409).
 *     tags: [Pagos]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid }, description: "Id del pedido" }
 *       - $ref: '#/components/parameters/IdempotencyKey'
 *     responses:
 *       200:
 *         description: Pedido pagado con sus líneas, pago y reservas
 *       402:
 *         description: Stripe no ha cobrado (tarjeta rechazada, pago cancelado o sin terminar)
 *       403:
 *         description: Solo para el rol user
 *       404:
 *         description: El pedido no existe o no es tuyo
 *       409:
 *         description: Pago en proceso, plazo caducado (con devolución) o la misma Idempotency-Key aún se está procesando
 *       502:
 *         description: No se pudo contactar con Stripe
 */
router.post("/:id/confirm", validate(uuidParamsSchema, "params"), idempotent, paymentController.confirm);

export default router;
