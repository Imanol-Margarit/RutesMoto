# Moto Routes API

API REST de Moto Routes: panel de rutas en moto (rutas, salidas, guías, categorías, localizaciones, usuarios y roles) y tienda (catálogo, comentarios, wishlist, carrito, checkout, pago con Stripe y reservas).

- **Backend**: Node.js + Express 5 (ES Modules)
- **Base de datos**: PostgreSQL 16 (SQL directo con `pg`, sin ORM)
- **Validación**: Zod (esquemas `.strict()`)
- **Autenticación**: JWT + refresh token, solo en cookies HttpOnly
- **Pagos**: Stripe (PaymentIntents, modo test)
- **Documentación**: Swagger en `/api/docs` y pruebas manuales en `postman.md`

Angular no llama a esta API directamente: pasa por `moto-routes-gateway` (puerto 4000).

## Requisitos

- Node.js 20 o superior
- Docker y Docker Compose (para PostgreSQL)
- Una cuenta de Stripe en modo test (para pagar)

## Instalación

```bash
npm install
cp .env.example .env      # y rellena JWT_SECRET y STRIPE_SECRET_KEY
docker compose up -d
npm run seed
npm run dev
```

La API arranca en `http://localhost:3000`.

## Variables de entorno

| Variable | Ejemplo | Para qué sirve |
|---|---|---|
| `PORT` | `3000` | Puerto de la API |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5433/moto_routes` | Conexión a PostgreSQL |
| `CORS_ORIGIN` | `http://localhost:4200` | Orígenes permitidos (separados por coma) |
| `JWT_SECRET` | cadena larga aleatoria | Firma del access token |
| `JWT_ACCESS_EXPIRES_IN` | `1h` | Duración del access token |
| `REFRESH_TOKEN_DAYS` | `7` | Duración del refresh token |
| `PAYMENT_HOLD_MINUTES` | `15` | Minutos para pagar antes de que caduque la reserva |
| `STRIPE_SECRET_KEY` | `sk_test_...` | Clave **secreta** de Stripe (modo test). Sin ella, los pagos responden 503 |

PostgreSQL usa el puerto **5433** para no chocar con otros proyectos que usen el 5432.
La clave secreta de Stripe solo vive en este `.env` (está en `.gitignore`); nunca en el frontend ni en git.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Arranca la API y se reinicia al cambiar archivos |
| `npm start` | Arranca la API sin recargas |
| `npm run seed` | Borra el esquema `public`, crea las tablas desde `db/moto_routes_schema.sql` y carga los datos de ejemplo |

> `npm run seed` borra **todos** los datos antes de cargar los de ejemplo.

Usuarios de prueba (contraseña `Motoroutes123`): `admin@motoroutes.local` (admin), `lucia@motoroutes.local` (host) y `marcos@motoroutes.local` (user).

## Base de datos

El esquema está en `db/moto_routes_schema.sql` (solo estructura). Los datos de ejemplo, en `src/seeders/seed.js`.

| Tabla | Contenido |
|---|---|
| `roles`, `users`, `profiles` | Roles (admin, host, user), cuentas y perfil |
| `refresh_tokens`, `access_tokens` | Sesiones (tokens guardados hasheados con SHA-256) |
| `hosts`, `categories`, `locations` | Guías, tipos de ruta y localizaciones |
| `rutas`, `rutas_images` | Rutas de moto y sus imágenes |
| `departures` | Salidas de una ruta: `capacity`, `booked_participants` (vendidas), `reserved_participants` (pendientes de pago), `price`, `status` |
| `hosts_images`, `categories_images`, `locations_images`, `users_images` | Imágenes de cada entidad |
| `comments` | Valoración (1–5) y comentario de un usuario en una ruta |
| `wishlists` | Rutas guardadas por cada usuario |
| `carts`, `cart_items` | Carrito activo del usuario (con `version`) y sus líneas |
| `idempotency_keys` | Respuestas guardadas de las peticiones con `Idempotency-Key` (24 h) |
| `orders`, `order_items` | Pedido (`pending`, `paid`, `cancelled`) y sus líneas con el precio del momento |
| `payments` | Pago del pedido (`pending`, `paid`, `failed`, `refunded`) con su PaymentIntent de Stripe |
| `bookings` | Una reserva por línea (`pending_payment`, `confirmed`, `expired`, `cancelled`, `completed`), con `booking_code` y `expires_at` |

Convenciones:
- Tablas y columnas en **snake_case**; la **API** en **camelCase** (los repositorios traducen con `AS "camelCase"`).
- Borrado lógico con `deleted_at`. Nada se elimina físicamente.
- `is_active` es el interruptor de activo/inactivo. `status` es el estado propio de cada tabla.

## Estructura del proyecto

```
db/
  moto_routes_schema.sql     Tablas (sin datos)
src/
  config/                    PostgreSQL (withTransaction, withRetryTransaction), logger y Swagger
  controllers/               Reciben la petición y responden
  middlewares/               Autenticación, roles, validación, If-Match, Idempotency-Key y errores
  models/                    Tabla, columnas (API → base de datos) y relaciones
  repositories/              Consultas SQL
  routes/                    Rutas HTTP con Swagger JSDoc
  schemas/                   Validación Zod
  seeders/                   Datos de ejemplo
  services/                  Lógica de negocio (stripe.service.js solo habla con Stripe)
  utils/                     Errores, JWT, contraseñas, códigos, slug, SKU, filtros y respuestas
  app.js                     Configuración de Express
  server.js                  Arranque y tareas periódicas (caducidad de pagos, salidas terminadas, limpieza de idempotencia)
```

## Endpoints

Todos empiezan por `/api`. La lista completa con cuerpos y respuestas está en Swagger (`/api/docs`) y en `postman.md`.

**Panel** (admin o host; en pedidos y reservas el host solo ve lo de sus rutas):

| Recurso | Endpoints |
|---|---|
| Rutas | `GET/POST /routes`, `GET /routes/active`, `/inactive`, `/deleted`, `/slug/:slug`, `GET/PATCH/DELETE /routes/:id`, `PATCH /routes/:id/status`, `/activate`, `/deactivate`, `/restore` |
| Salidas | `GET/POST /departures`, `GET /departures/active`, `/inactive`, `/deleted`, `/slug/:slug`, `/sku/:sku`, `GET/PATCH/DELETE /departures/:id`, `PATCH /departures/:id/status`, `/activate`, `/deactivate`, `/restore` |
| Guías, categorías, localizaciones | Mismo patrón en `/hosts`, `/categories`, `/locations` |
| Usuarios y roles | Mismo patrón en `/users` y `/roles` |
| Imágenes | `GET/POST /<entidad>/:id/images`, `PATCH/DELETE /<entidad>/:id/images/:imageId` |
| Pedidos | `GET /orders` (filtros `search`, `status`), `GET /orders/:id` (solo lectura) |
| Reservas | `GET /bookings` (filtros `search`, `status`) |

**Autenticación y perfil**: `POST /auth/register`, `/login`, `/refresh`, `/logout`, `GET /auth/me`, `GET/PUT /profile`.

**Tienda** (pública): `GET /shop/routes`, `/shop/routes/:slug`, `/shop/routes/:slug/departures`, `/shop/categories`, `/shop/hosts`, `/shop/locations`.

**Usuario** (con sesión):

| Módulo | Endpoints | Notas |
|---|---|---|
| Comentarios | `GET/POST /comments/route/:slug`, `PATCH/DELETE /comments/:id` | Leer es público. Uno por usuario y ruta |
| Wishlist | `GET /wishlist`, `POST/DELETE /wishlist/:slug` | |
| Carrito | `GET /cart`, `POST /cart/items`, `PUT/DELETE /cart/items/:id`, `DELETE /cart/clear` | `POST` con `Idempotency-Key`; `PUT/DELETE` con `If-Match` |
| Checkout | `POST /checkout` | `If-Match` + `Idempotency-Key`. Aparta plazas y crea el pedido pendiente |
| Pagos (Stripe) | `POST /payments/:orderId/intent`, `POST /payments/:orderId/confirm` | Solo rol `user`. `confirm` con `Idempotency-Key` |
| Mis reservas | `GET /bookings/me` | |

## Compra: carrito → checkout → pago → reserva

1. **Carrito**: el precio no se guarda, se lee de la salida. No se puede añadir más de las plazas libres.
2. **Checkout** (`POST /checkout`, una transacción): aparta las plazas (`reserved_participants += q`), crea el pedido `pending`, sus líneas, el pago `pending` y una reserva `pending_payment` por línea con `expires_at` (15 min). El carrito queda `converted`. Pedidos de menos de 0,50 € → 422 (mínimo de Stripe). Solo se paga con tarjeta (`paymentMethod: "card"`).
3. **Intent** (`POST /payments/:orderId/intent`): crea (o reutiliza) **un único PaymentIntent por pedido** y devuelve el `clientSecret` para el Payment Element de Stripe.
4. **Confirm** (`POST /payments/:orderId/confirm`): consulta el PaymentIntent en Stripe, valida importe, moneda y `metadata`, y solo si está `succeeded` marca pago y pedido `paid`, pasa las plazas de apartadas a vendidas y confirma las reservas.
5. **Caducidad**: cada minuto se caducan los pedidos vencidos: reservas `expired`, pedido `cancelled`, pago `failed`, plazas liberadas y PaymentIntent cancelado en Stripe (o devuelto si justo se cobró).
6. **Terminadas**: cada 5 minutos, las salidas cuyo fin ya pasó pasan a `completed`, y sus reservas confirmadas también.

## Casos límite cubiertos

| Caso | Qué pasa |
|---|---|
| Doble clic en "Confirmar pedido" o "Pagar" | `Idempotency-Key` devuelve la misma respuesta; `If-Match` y `uq_orders_cart` impiden un segundo pedido del mismo carrito; un solo PaymentIntent por pedido; `confirm` no repite si ya está `paid` |
| Dos usuarios compran las últimas plazas | Las plazas se apartan con un único `UPDATE … WHERE libres >= q` (atómico). La restricción `chk_departure_availability` (vendidas + apartadas ≤ capacidad) es la última barrera |
| No hay plazas al pagar | No puede pasar: se apartaron en el checkout. Si no hay plazas, el checkout responde 409 antes de cobrar |
| El usuario cierra o recarga la ventana | El pedido se reanuda con `/shop/checkout?order=<id>`; si Stripe ya cobró, se confirma directamente. Si no vuelve, al caducar se devuelve el dinero |
| Pagar justo cuando caduca | El pedido se bloquea (`FOR UPDATE`): gana el primero. Si ya caducó y Stripe cobró → devolución automática y 409 |
| Borrar o cancelar una salida con reservas | 409: no se puede si tiene plazas vendidas o pendientes de pago (comprobado en el mismo `UPDATE`). Se puede desactivar para dejar de venderla |
| Reducir la capacidad por debajo de vendidas + apartadas | 400 |
| Cambiar el precio de una salida | No afecta a pedidos hechos: `order_items` guarda el precio del momento |
| Pagar una salida borrada | `confirmSeats` exige `deleted_at IS NULL`: el pago se rechaza y, si Stripe cobró, se devuelve |
| Manipular el importe o pagar el pedido de otro | Se valida importe, moneda y `metadata` del PaymentIntent; los pedidos se filtran por usuario (404) |
| Errores transitorios (deadlock, serialización, conexión) | `withRetryTransaction` repite hasta 3 veces (100/200/400 ms) |
| Stripe caído o sin clave | 502 o 503; el pedido sigue pendiente hasta que caduca |

Pendiente: webhook de Stripe (un pago en `processing` al caducar no se puede cancelar) y mensajes de error de Stripe en español.

## Formato de respuesta

Éxito:
```json
{ "success": true, "message": "Ruta creada correctamente", "data": { } }
```

Error de validación (400):
```json
{
  "success": false,
  "message": "Error de validación",
  "errors": [ { "field": "difficulty", "message": "La dificultad debe ser: facil, media o dificil" } ]
}
```

Otros: `401` (sin sesión), `403` (sin permiso), `404`, `409` (conflicto: duplicado, versión, plazas, caducado), `428` (falta `If-Match`), `422` (`Idempotency-Key` con otro body, importe no válido), `402` (pago rechazado), `502`/`503` (Stripe). Los errores de PostgreSQL se traducen a mensajes en español por el nombre de la constraint.

## Slugs

- Las rutas tienen slug a partir del título, y las salidas a partir del slug de la ruta y la fecha.
- Si el slug ya existe, se añade `-2`, `-3`... Las filas borradas también reservan su slug.
