import { Router } from "express";
import { bookingController } from "../controllers/booking.controller.js";
import { authenticate } from "../middlewares/authentication.middleware.js";
import { requireWriter } from "../middlewares/authorization.middleware.js";

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /api/bookings/me:
 *   get:
 *     summary: Mis reservas (tickets) con su ruta, salida y pedido
 *     tags: [Reservas]
 *     security: [{ cookieAuth: [] }]
 *     responses:
 *       200:
 *         description: Lista de reservas, las más recientes primero
 *       401:
 *         description: Sin sesión
 */
router.get("/me", bookingController.listMine);

/**
 * @swagger
 * /api/bookings:
 *   get:
 *     summary: Reservas del panel (admin ve todas; host, solo las de sus rutas)
 *     tags: [Reservas]
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - { name: search, in: query, schema: { type: string }, description: "Localizador, nº de pedido, cliente o ruta" }
 *       - { name: status, in: query, schema: { type: string, enum: [pending_payment, confirmed, expired, cancelled, completed] } }
 *     responses:
 *       200:
 *         description: Lista de reservas con el cliente
 *       401:
 *         description: Sin sesión
 *       403:
 *         description: Solo admin o host
 */
router.get("/", requireWriter, bookingController.list);

export default router;
