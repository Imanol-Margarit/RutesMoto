import "dotenv/config";
import { connectDB } from "./config/db.js";
import app from "./app.js";
import { scheduleIdempotencyCleanup } from "./middlewares/idempotency.middleware.js";
import { schedulePaymentExpiration } from "./services/payment.service.js";
import { scheduleDepartureCompletion } from "./services/departure.service.js";
const PORT = process.env.PORT || 3000;

connectDB()
  .then(() => {
    // Borra las Idempotency-Keys caducadas (más de 24 h) al arrancar y cada hora.
    scheduleIdempotencyCleanup();
    // Caduca los pedidos sin pagar a tiempo (libera sus plazas) al arrancar y cada minuto.
    schedulePaymentExpiration();
    // Pasa a completed las salidas terminadas y sus reservas confirmadas, al arrancar y cada 5 min.
    scheduleDepartureCompletion();
    app.listen(PORT, () => console.log(`API escuchando en el puerto ${PORT}`));
  })
  .catch((err) => {
    console.error("Error al conectar con la base de datos:", err);
    process.exit(1);
  });
