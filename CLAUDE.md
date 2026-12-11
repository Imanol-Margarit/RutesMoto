# Moto Routes (Motoruta)

Proyecto de clase: tienda y panel de rutas en moto. Monorepo con 4 aplicaciones.

## Preferencias
- Responder en **español**, de forma **concisa**.
- Si pido revisar o planificar, **explicar qué y cómo antes de modificar nada**.
- No hacer comprobaciones ni pruebas si no las pido: las hago yo.
- No ejecutar `npm run seed` sin preguntar: hace `DROP SCHEMA` y borra los datos.

## Estructura y puertos
| Carpeta | Qué es | Puerto | Arrancar |
|---|---|---|---|
| `moto-routes-backend` | API REST (Express 5 + PostgreSQL con `pg`, sin ORM) | 3000 | `npm run dev` |
| `moto-routes-ai` | Agente IA (Groq) que consulta la API | 3001 | `npm run dev` |
| `moto-routes-gateway` | Proxy: `/api/ia` → IA, `/api` → backend. Gestiona el CORS | 4000 | `npm run dev` |
| `moto-routes-frontend` | Angular (standalone, signals, Tailwind) | 4200 | `npm start` |

- Angular solo habla con el gateway (`environment.apiUrl = http://localhost:4000/api`).
- PostgreSQL en Docker (`moto-routes-backend/docker-compose.yml`), puerto 5433.
- Esquema: `moto-routes-backend/db/moto_routes_schema.sql`. Datos: `npm run seed` (usuarios de prueba `admin@`, `lucia@` (host), `marcos@` (user) `@motoroutes.local`, contraseña `Motoroutes123`).
- Pruebas manuales de la API: `moto-routes-backend/postman.md`.

## Backend: convenciones
- Capas: `routes` (con Swagger JSDoc) → `controllers` → `services` → `repositories` → `models`.
- Validación con Zod en `schemas/` + `validate(schema)`. Los esquemas son `.strict()`.
- Errores: `throw new AppError(mensaje, status)`. `error.middleware.js` traduce errores de PostgreSQL por nombre de constraint.
- Respuestas: `respond(res, status, message, data)` → `{ success, message, data }`.
- La API usa camelCase; la BD, snake_case (alias `AS "camelCase"` en los SELECT). Borrado lógico con `deleted_at`.
- Transacciones: `withTransaction(async (client) => ...)` de `config/db.js`; los repositorios aceptan `client = pool`.
- Mensajes y comentarios en español.
- El autor/propietario sale siempre de `req.user` (sesión), nunca del body ni de la URL.
- Las piezas de la tarjeta de ruta de la tienda (`SELECT_CARD`, `BASE_FROM`, `JOIN_CARD_DATA`, `BASE_CONDITIONS` en `shop.repository`, `toRouteCard` en `shop.service`) se exportan para reutilizarlas.

## Módulos de usuario
| Módulo | Tabla | Endpoints | Acceso |
|---|---|---|---|
| Comentarios | `comments` (ruta ↔ usuario, `rating` 1–5, `content`; único vivo por usuario y ruta: `uq_comments_ruta_user`) | `GET/POST /api/comments/route/:slug`, `PATCH/DELETE /api/comments/:id` | Leer: público. Crear: con sesión. Editar: autor. Borrar: autor, admin o host |
| Wishlist | `wishlists` (N:M usuario ↔ ruta; único vivo: `uq_wishlists_user_ruta`) | `GET /api/wishlist`, `POST/DELETE /api/wishlist/:slug` | Todo con sesión. POST idempotente |
| Carrito | `carts` (uno `active` por usuario: `uq_carts_user_active`) + `cart_items` (salida + `quantity`; único vivo: `uq_cart_items_cart_departure`) | `GET /api/cart`, `POST /api/cart/items`, `PUT/DELETE /api/cart/items/:id`, `DELETE /api/cart/clear` | Todo con sesión |
| Checkout | `orders` (`pending`) → `order_items` (precio del momento) → `payments` (`pending`, simulado) → `bookings` (`pending_payment`, `expires_at`, `booking_code`, una por línea). `uq_orders_cart`: un pedido por carrito | `POST /api/checkout` | Con sesión, `If-Match` + `Idempotency-Key` |
| Pagos (Stripe) | `payments` (`stripe_payment_intent_id` único, `idempotency_key`, `error_message`) | `POST /api/payments/:orderId/intent`, `POST /api/payments/:orderId/confirm` | Solo rol `user` (dueño del pedido). `confirm` con `Idempotency-Key` |
| Reservas | `bookings` (`pending_payment`, `confirmed`, `expired`, `cancelled`, `completed`) | `GET /api/bookings/me`, `GET /api/bookings` (filtros `search`, `status`) | `me`: con sesión. Listado: admin (todas) o host (solo las de sus rutas) |
| Pedidos (panel) | `orders` + `order_items` + `payments` + `bookings` | `GET /api/orders` (filtros `search`, `status`), `GET /api/orders/:id` | Admin: todos. Host: solo pedidos con líneas de sus rutas (y solo esas líneas; `itemsTotal`). Solo lectura |

- Carrito: el precio no se guarda, se lee de `departures`; subtotales y total los calcula `cart.service`. Añadir una salida repetida suma la cantidad (upsert). Se valida que la salida sea reservable y que `quantity` ≤ plazas libres (`FOR UPDATE`). El `PUT` puede cambiar a otra salida de la misma ruta. El checkout (`services/checkout.service.js`) convierte el carrito en una transacción y lo deja `converted`.
- Plazas: libres = `capacity - booked_participants - reserved_participants`. `chk_departure_availability` (booked + reserved ≤ capacity) es la última barrera contra el overbooking. Las operaciones de plazas del checkout/pago están en `departure.repository` (`reserveSeats`, `confirmSeats`, `releaseSeats`) y son **un único `UPDATE … WHERE condición`** atómico, nunca leer → validar → guardar.
- Integridad de salidas: borrar (`softDelete`) o cancelar (`status: 'cancelled'` por `/status` o `PATCH /:id`) exige `booked = 0 AND reserved = 0` en el mismo `UPDATE` (`NO_SEATS`); si no, 409 (desactivar sí se puede). `confirmSeats` exige `deleted_at IS NULL`; si falla, es `not_payable` (se devuelve el cobro).
- Checkout (`checkout.service`): en una transacción, aparta plazas (`reserved += q`, líneas ordenadas por id de salida), crea order `pending`, items, payment `pending` y bookings `pending_payment` con `expires_at` (`PAYMENT_HOLD_MINUTES`, 15 por defecto). Total < `MIN_ORDER_AMOUNT` (0,50 €, mínimo de Stripe) → 422. Único método de pago: `card` (esquema Zod y `payments_method_check`).
- Pago (`payment.service.confirm`, la lógica de negocio): bloquea el pedido (`FOR UPDATE`); idempotente (si ya está `paid`, no repite). payment y order `paid`, `booked += q`, `reserved -= q`, `full` si se llena, bookings `confirmed`. Si el plazo venció, caduca el pedido y responde 409.
- Stripe (solo pasarela; el backend decide los estados). `services/stripe.service.js` solo habla con Stripe (crear/consultar/cancelar PaymentIntent, devolver). En `payment.service`:
  - `createIntent`: un **único PaymentIntent por pedido** con `total_amount` (céntimos, `eur`, `metadata` `order_id`/`user_id`). Si existe, se reutiliza; si no, se crea con una `idempotency_key` UUID guardada de forma atómica en `payments` (`WHERE idempotency_key IS NULL`) y se enlaza con `UPDATE … WHERE stripe_payment_intent_id IS NULL`. No bloquea el pedido mientras llama a Stripe. Comprueba que el importe del pago coincide con el del pedido.
  - `confirmWithStripe`: consulta el PaymentIntent, valida importe/moneda/metadata y solo si es `succeeded` llama a `confirm()`. `processing` → 409; rechazado/cancelado → 402 (se puede reintentar). Si el pedido ya no se puede pagar (caducado), **devolución automática** (`refund_<intent>`) y pago `refunded`. El futuro webhook llamará a `confirmWithStripe(orderId)` sin `userId`.
  - Caducidad: tras el COMMIT, `cancelOrRefund` cancela el PaymentIntent en Stripe (o lo devuelve si justo se cobró). Si Stripe falla, solo se registra.
  - Variables: `STRIPE_SECRET_KEY` (backend `.env`); `stripePublishableKey` (frontend `environment*.ts`). Sin clave: 503.
- Caducidad: `schedulePaymentExpiration` (desde `server.js`, cada minuto) caduca los pedidos con bookings vencidos (`SKIP LOCKED`): booking `expired`, order `cancelled`, payment `failed`, `reserved -= q`. El carrito no se restaura (queda `converted`).
- Terminadas: `scheduleDepartureCompletion` (`departure.service`, desde `server.js`, cada 5 min): salidas `scheduled`/`full` con `end_datetime` pasado → `completed`, y sus bookings `confirmed` → `completed` (un `UPDATE` atómico cada uno).
- Host en el panel: `hosts.user_id` → `rutas.host_id`. `bookingRepository.findAll` y `orderRepository.findAllForPanel`/`findByIdForPanel` reciben `{ hostUserId }` (si `role === "host"`) y filtran por sus rutas.
- Reintentos: `withRetryTransaction` (`config/db.js`) repite la transacción hasta 3 veces con backoff exponencial (100/200/400 ms) ante errores transitorios (deadlock, `40001`, conexión). Lo usan checkout, pago y caducidad.
- Orden de bloqueo: carrito → salidas (checkout); pedido → salidas (pago y caducidad).
- Concurrencia: **pesimista** en las plazas (`FOR UPDATE` de la salida) y **optimista** en el carrito (`carts.version`): `PUT/DELETE` de líneas y `/clear` exigen `If-Match` con `data.version` (`middlewares/version.middleware.js`); si no coincide, 409. Orden de bloqueo: carrito → salida.
- Idempotencia: `POST /cart/items` exige `Idempotency-Key` (`middlewares/idempotency.middleware.js` + tabla `idempotency_keys`, 24 h, limpieza cada hora desde `server.js`). Misma clave y body → respuesta guardada (`Idempotent-Replayed: true`); otro body → 422; en curso → 409.

- Rutas: `distanceKm` > 0 (mínimo 0.1). Se crean como `borrador` si no se indica estado. Para estar `publicada` (al crear, editar o `/status`) necesitan distancia, descripción, punto de salida, categoría y localización (`validatePublishable` en `route.service`).
- Solo se comenta o guarda en rutas publicadas (`shopRepository.findRouteBySlug`).
- El detalle `GET /api/shop/routes/:slug` incluye `rating: { count, average }` y `wishlistCount`.
- IA: `GET /api/ia/agent/comments/:slug/summary` resume los comentarios con Groq (`services/comments-summary.service.js`, caché en memoria por ruta).

## Autenticación
- Roles: `admin`, `host` (escriben, entran al panel) y `user` (cliente). El registro público siempre crea `user`.
- Endpoints `/api/auth`: `register`, `login`, `refresh`, `logout`, `me`.
- Tokens **solo en cookies HttpOnly**, nunca en el JSON:
  - `access_token`: JWT de 1 h (`JWT_ACCESS_EXPIRES_IN`), path `/api`.
  - `refresh_token`: aleatorio de 7 días (`REFRESH_TOKEN_DAYS`), path `/api/auth`.
- Los dos se guardan **hasheados (SHA-256)** en `refresh_tokens` y `access_tokens` (con `status` active/revoked). Cada access se enlaza a su refresh (`refresh_token_id`).
- `/refresh` rota el par. Si se reutiliza un refresh revocado, se revocan todas las sesiones del usuario.
- `/logout` no exige access: revoca el refresh y su access, y borra las cookies.
- Middleware `authenticate`: solo cookie; verifica el JWT y que el access esté activo en la BD (1 consulta con JOIN a users y roles). `requireWriter` = admin o host.

## Frontend: convenciones
- `ApiService` envuelve HttpClient con Promises y `withCredentials: true`.
- Estado con signals en `core/stores` y `auth/auth.store.ts` (`user`, `role`, `isAuthenticated`, `isAdmin`; `canWrite` es alias de `isAdmin`).
- Interceptors (orden importa): `request → loading → error → auth`. `auth` hace el refresh ante un 401 y repite la petición; `error` va por fuera para avisar solo del error final.
- Guards: `authGuard` (sesión), `adminGuard` (panel), `roleGuard`. Rutas públicas: `/shop`, `/login`, `/register`. `/shop/wishlist` exige sesión.
- Componentes de usuario:
  - `features/shop/components/route-comments`: lista, formulario y botón "Resumir con IA" en el detalle (emite `statsChange`).
  - `shared/components/wishlist-button` (corazón, `variant` `full`/`icon`; sin sesión lleva a `/login?returnUrl`) y `wishlist-link` (corazón con badge en el navbar de la tienda y del panel).
  - `features/shop/pages/shop-wishlist`: página de rutas guardadas (reutiliza `route-shop-card`).
- Wishlist: `WishlistStore` (signals: `items`, `slugs`, `count`) + `WishlistService` (carga al iniciar sesión, vacía al cerrarla, `toggle` optimista).
- Carrito: `CartStore` (guarda el carrito tal cual llega de la API; ignora respuestas con `version` menor) + `CartService` (carga al iniciar sesión; envía `If-Match` y `Idempotency-Key`). `AddToCart` reutiliza la misma clave si la petición no obtuvo respuesta (timeout, 502/504). `ApiService` acepta cabeceras opcionales. Componentes: `shared/components/cart-icon` (header de tienda y panel), `features/shop/components/add-to-cart` (en cada salida del detalle), `cart-item`, `cart-summary` y la página `features/shop/pages/shop-cart` (`/shop/cart`, con `authGuard`).
- Checkout: `CheckoutService` (`checkout()` con `If-Match` + `Idempotency-Key`; `createIntent()`; `confirm()` con `Idempotency-Key`). Página `features/shop/pages/shop-checkout` (`/shop/checkout`, `authGuard`): "Confirmar pedido" (aparta plazas y pone `?order=<id>` en la URL) → `/intent` → **Payment Element** de Stripe (`@stripe/stripe-js`) → `stripe.confirmPayment({ redirect: 'if_required' })` → `/confirm`. Cuenta atrás hasta `expiresAt`. `/shop/checkout?order=<id>` reanuda el pago (recarga, 3D Secure, campana, "Mis reservas"); si Stripe ya cobró, confirma directamente. Solo el rol `user` puede confirmar el pedido. Botón "Finalizar compra" en `cart-summary`, deshabilitado si hay líneas no disponibles.
- Reservas: `BookingsService`; estados y colores en `BOOKING_STATUS_LABELS`/`BOOKING_STATUS_CLASSES`. Perfil: `features/profile/components/my-bookings` ("Mis reservas"; "Pagar pedido" en las pendientes lleva a `/shop/checkout?order=<id>`). Panel: `features/bookings/pages/bookings-list` (`/bookings`, `adminGuard`, enlace "Reservas" en el sidebar), solo lectura. El listado de salidas muestra las plazas pendientes de pago.
- Pedidos (panel): `OrdersService` (`getAll`, `getById`), modelo `PanelOrder` (con `itemsTotal`) y `ORDER_STATUS_CLASSES`/`PAYMENT_STATUS_LABELS`/`PAYMENT_STATUS_CLASSES` en `order.model.ts`. Página `features/orders/pages/orders-list` (`/orders`, `adminGuard`, enlace "Pedidos" en el sidebar): tabla con filtros, fila desplegable con líneas, reservas y pago (PaymentIntent, error). Solo lectura. El host ve "Tu parte" (`itemsTotal`).
- Pagos pendientes: `PendingPaymentsStore` (pedidos `pending_payment` agrupados por pedido, sin los ya vencidos; reloj cada 30 s) + `PendingPaymentsService` (carga al iniciar sesión, vacía al cerrarla; lo recargan `CheckoutService` tras confirmar/pagar y `my-bookings` al cargar). Sin endpoint propio: usa `GET /bookings/me`. Componente `shared/components/pending-payments-icon` (campana con badge, solo si hay pendientes; lleva a `/profile#reservas`) en el header de la tienda y del panel. Aviso ámbar en "Mis reservas".
- Llamadas a la IA con `fetch` en `AgentService` (Groq puede tardar más que `apiTimeoutMs`).
