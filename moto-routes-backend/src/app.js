import express from "express";
import swaggerUi from "swagger-ui-express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { consoleLogger, fileLogger } from "./config/logger.js";
import { swaggerSpec } from "./config/swagger.js";
import routeRoutes from "./routes/route.routes.js";
import departureRoutes from "./routes/departure.routes.js";
import hostRoutes from "./routes/host.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import locationRoutes from "./routes/location.routes.js";
import userRoutes from "./routes/user.routes.js";
import roleRoutes from "./routes/role.routes.js";
import authRoutes from "./routes/auth.routes.js";
import profileRoutes from "./routes/profile.routes.js";
import shopRoutes from "./routes/shop.routes.js";
import commentRoutes from "./routes/comment.routes.js";
import wishlistRoutes from "./routes/wishlist.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import checkoutRoutes from "./routes/checkout.routes.js";
import orderRoutes from "./routes/order.routes.js";
import bookingRoutes from "./routes/booking.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import { errorHandler, notFoundHandler } from "./middlewares/error.middleware.js";

const app = express();

const corsOptions = {
  origin: process.env.CORS_ORIGIN?.split(",") || "http://localhost:4200",
  credentials: true,
};

app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use(helmet({ frameguard: { action: "deny" } }));
app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());
app.use(consoleLogger);
app.use(fileLogger);

/**
 * @swagger
 * /api/health:
 *   get:
 *     summary: Comprobar que la API responde
 *     tags: [Sistema]
 *     responses:
 *       200:
 *         description: API en funcionamiento
 */
app.get("/api/health", (_req, res) => {
  res.status(200).json({ success: true, message: "API en funcionamiento" });
});

app.use("/api/routes", routeRoutes);
app.use("/api/departures", departureRoutes);
app.use("/api/hosts", hostRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/locations", locationRoutes);
app.use("/api/users", userRoutes);
app.use("/api/roles", roleRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/shop", shopRoutes);
app.use("/api/comments", commentRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/checkout", checkoutRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/payments", paymentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
