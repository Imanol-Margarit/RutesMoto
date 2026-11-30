import "dotenv/config";
import { connectDB } from "./config/db.js";
import app from "./app.js";
import { scheduleIdempotencyCleanup } from "./middlewares/idempotency.middleware.js";
const PORT = process.env.PORT || 3000;

connectDB()
  .then(() => {
    // Borra las Idempotency-Keys caducadas (más de 24 h) al arrancar y cada hora.
    scheduleIdempotencyCleanup();
    app.listen(PORT, () => console.log(`API escuchando en el puerto ${PORT}`));
  })
  .catch((err) => {
    console.error("Error al conectar con la base de datos:", err);
    process.exit(1);
  });
