import { Router } from "express";
import { orderController } from "../controllers/order.controller.js";
import { validate } from "../middlewares/validation.middleware.js";
import { authenticate } from "../middlewares/authentication.middleware.js";
import { requireWriter } from "../middlewares/authorization.middleware.js";
import { uuidParamsSchema } from "../schemas/common.schema.js";

const router = Router();

// Gestión de pedidos del panel (solo lectura): admin ve todos; host, solo los de sus rutas.
router.use(authenticate, requireWriter);

/**
 * @swagger
 * /api/orders:
 *   get:
 *     summary: Pedidos del panel con cliente, pago y líneas (admin ve todos; host, solo los de sus rutas)
 *     tags: [Pedidos]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - { name: search, in: query, schema: { type: string }, description: "Nº de pedido, email o nombre del cliente" }
 *       - { name: status, in: query, schema: { type: string, enum: [pending, paid, cancelled] } }
 *     responses:
 *       200:
 *         description: Lista de pedidos, los más recientes primero. itemsTotal suma solo las líneas devueltas
 *       400:
 *         description: Filtro no válido
 *       401:
 *         description: Sin sesión
 *       403:
 *         description: Solo admin o host
 */
router.get("/", orderController.list);

/**
 * @swagger
 * /api/orders/{id}:
 *   get:
 *     summary: Detalle de un pedido (cliente, pago con su PaymentIntent, líneas y reservas)
 *     tags: [Pedidos]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200:
 *         description: Pedido
 *       400:
 *         description: Id no válido
 *       401:
 *         description: Sin sesión
 *       403:
 *         description: Solo admin o host
 *       404:
 *         description: No existe (o, para un host, no tiene líneas de sus rutas)
 */
router.get("/:id", validate(uuidParamsSchema, "params"), orderController.getById);

export default router;
