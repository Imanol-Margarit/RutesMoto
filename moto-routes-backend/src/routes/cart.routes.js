import { Router } from "express";
import { cartController } from "../controllers/cart.controller.js";
import { validate } from "../middlewares/validation.middleware.js";
import { authenticate } from "../middlewares/authentication.middleware.js";
import { requireIfMatch } from "../middlewares/version.middleware.js";
import { idempotent } from "../middlewares/idempotency.middleware.js";
import { uuidParamsSchema } from "../schemas/common.schema.js";
import { addCartItemSchema, updateCartItemSchema } from "../schemas/cart.schema.js";

const router = Router();

// Todo el carrito es privado: exige sesión (JWT en cookie, cualquier rol).
// Cambiar, quitar y vaciar exigen If-Match con data.version (bloqueo optimista).
// Añadir exige Idempotency-Key (no se suma dos veces si la petición se repite).
router.use(authenticate);

/**
 * @swagger
 * /api/cart:
 *   get:
 *     summary: Mi carrito actual con totales calculados por el backend
 *     tags: [Carrito]
 *     security: [{ cookieAuth: [] }]
 *     responses:
 *       200:
 *         description: "{ _id, status, items, summary: { lines, totalItems, total, currency, unavailableItems } }"
 *       401:
 *         description: Sin sesión
 */
router.get("/", cartController.get);

/**
 * @swagger
 * /api/cart/clear:
 *   delete:
 *     summary: Vaciar mi carrito
 *     tags: [Carrito]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - $ref: '#/components/parameters/IfMatch'
 *     responses:
 *       200:
 *         description: Carrito vacío
 *       409:
 *         description: El carrito ha cambiado (versión antigua)
 *       401:
 *         description: Sin sesión
 */
router.delete("/clear", requireIfMatch, cartController.clear);

/**
 * @swagger
 * /api/cart/items:
 *   post:
 *     summary: Añadir una salida al carrito (si ya está, suma la cantidad)
 *     description: Idempotente con la cabecera Idempotency-Key. Repetir la misma clave devuelve la respuesta guardada sin volver a sumar.
 *     tags: [Carrito]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - $ref: '#/components/parameters/IdempotencyKey'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CartItemInput' }
 *     responses:
 *       201:
 *         description: Línea nueva en el carrito (o respuesta repetida, con la cabecera Idempotent-Replayed)
 *       200:
 *         description: La salida ya estaba, se ha incrementado la cantidad
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         description: Sin sesión
 *       404:
 *         description: La salida no existe o ya no está disponible
 *       409:
 *         description: No quedan plazas suficientes, o la misma Idempotency-Key aún se está procesando
 *       422:
 *         description: Idempotency-Key ya usada con otro body
 */
router.post("/items", validate(addCartItemSchema), idempotent, cartController.addItem);

/**
 * @swagger
 * /api/cart/items/{id}:
 *   put:
 *     summary: Cambiar la cantidad o la fecha (otra salida de la misma ruta) de una línea
 *     tags: [Carrito]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *       - $ref: '#/components/parameters/IfMatch'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CartItemUpdate' }
 *     responses:
 *       200:
 *         description: Carrito actualizado
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       404:
 *         description: La línea no está en tu carrito o la salida no está disponible
 *       409:
 *         description: No quedan plazas suficientes o el carrito ha cambiado (versión antigua)
 *       428:
 *         description: Falta la cabecera If-Match
 *   delete:
 *     summary: Quitar una línea del carrito
 *     tags: [Carrito]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *       - $ref: '#/components/parameters/IfMatch'
 *     responses:
 *       200:
 *         description: Línea quitada
 *       404:
 *         description: La línea no está en tu carrito
 *       409:
 *         description: El carrito ha cambiado (versión antigua)
 */
router.put("/items/:id", validate(uuidParamsSchema, "params"), requireIfMatch, validate(updateCartItemSchema), cartController.updateItem);
router.delete("/items/:id", validate(uuidParamsSchema, "params"), requireIfMatch, cartController.removeItem);

export default router;
