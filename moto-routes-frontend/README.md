# Moto Routes — Frontend (Angular 20)

Aplicación Angular de Moto Routes con dos partes:

- **Tienda** (`/shop`, pública): catálogo de rutas, detalle con mapa, comentarios, wishlist, carrito, checkout con Stripe y chat con el agente IA.
- **Panel** (con sesión de admin o host): rutas, salidas, guías, categorías, localizaciones, usuarios, roles y reservas.

Standalone components, signals, control flow (`@if`, `@for`), Tailwind 4, SweetAlert2, Leaflet y `@stripe/stripe-js`.

## Requisitos

- Node.js 20 o superior
- El gateway en marcha en `http://localhost:4000` (con el backend y la IA detrás; ver sus README)

## Arrancar

```bash
npm install
npm start          # http://localhost:4200
```

Angular **solo habla con el gateway**. La configuración está en `src/environments/environment*.ts`:

| Clave | Valor | Para qué |
|---|---|---|
| `apiUrl` | `http://localhost:4000/api` | API principal (vía gateway) |
| `aiUrl` | `http://localhost:4000/api/ia` | Agente IA (vía gateway) |
| `apiTimeoutMs` | `10000` | Tiempo máximo de cada petición |
| `stripePublishableKey` | `pk_test_...` | Clave **publicable** de Stripe (la secreta solo va en el backend) |

## Estructura

```
src/app/
├── auth/                  Login, registro, AuthService, AuthStore, guards (auth, admin, role) e interceptor de refresh
├── core/
│   ├── interceptors/      request, loading y error
│   ├── models/            Tipos de la API (rutas, salidas, tienda, carrito, pedidos, reservas...)
│   ├── services/          ApiService (HttpClient con Promise) y un servicio por recurso
│   └── stores/            Estado con signals (listados, tienda, wishlist, carrito, pagos pendientes)
├── shared/components/     navbar, sidebar, carrito, wishlist, campana de pagos pendientes, mapa, chat, filtros...
├── layouts/               main-layout (panel) y shop-layout (tienda)
├── features/
│   ├── shop/              Tienda: home, listado, detalle, wishlist, carrito y checkout
│   ├── profile/           Perfil y "Mis reservas"
│   ├── orders/            Panel: pedidos con su pago y sus líneas (solo lectura)
│   ├── bookings/          Panel: listado de reservas (solo lectura)
│   ├── routes/            Panel: rutas e imágenes
│   ├── departures/        Panel: salidas
│   └── hosts/, categories/, locations/, users/, roles/
└── app.routes.ts          Carga diferida (lazy) de cada feature
```

## Rutas principales

| Ruta | Qué es | Acceso |
|---|---|---|
| `/shop`, `/shop/rutas`, `/shop/rutas/:slug` | Tienda, listado y detalle | Público |
| `/login`, `/register` | Sesión | Público |
| `/shop/wishlist`, `/shop/cart`, `/shop/checkout` | Wishlist, carrito y pago | Con sesión |
| `/profile` (`#reservas`) | Perfil y "Mis reservas" | Con sesión |
| `/routes`, `/departures`, `/hosts`, `/categories`, `/locations`, `/users`, `/roles`, `/orders`, `/bookings` | Panel | Admin o host (en `/orders` y `/bookings` el host solo ve lo de sus rutas) |

## Compra

1. **Carrito** (`CartStore` + `CartService`): envía `Idempotency-Key` al añadir e `If-Match` con la versión al cambiar o borrar líneas.
2. **Checkout** (`/shop/checkout`): "Confirmar pedido" aparta las plazas y pone `?order=<id>` en la URL.
3. **Pago**: `/intent` devuelve el `clientSecret`, se monta el **Payment Element** de Stripe y "Pagar" llama a `stripe.confirmPayment({ redirect: 'if_required' })` y después a `/confirm`. Hay una cuenta atrás hasta `expiresAt`.
4. **Reanudar**: `/shop/checkout?order=<id>` retoma el pago (recarga, 3D Secure, campana o "Mis reservas"). Si Stripe ya cobró, confirma directamente.
5. **Pagos pendientes**: la campana del header (`PendingPaymentsStore`) muestra los pedidos sin pagar y lleva a "Mis reservas".

Solo las cuentas con rol `user` pueden comprar. Tarjeta de prueba: `4242 4242 4242 4242`, fecha futura y cualquier CVC.

## Convenciones

- **Peticiones**: todas pasan por `ApiService` (Promises, `withCredentials: true`, cabeceras opcionales). Los servicios solo definen los endpoints. La IA se llama con `fetch` en `AgentService` porque puede tardar más que `apiTimeoutMs`.
- **Interceptors** (el orden importa): `request → loading → error → auth`. `auth` renueva la sesión ante un 401 y repite la petición; `error` muestra el aviso solo del error final.
- **Sesión**: los tokens van en cookies HttpOnly; Angular nunca los ve. `AuthStore` expone `user`, `role`, `isAuthenticated` e `isAdmin`.
- **Estado**: signals en `core/stores`. El carrito ignora respuestas con una `version` menor que la que ya tiene.
- **Carga**: skeleton mientras carga, estado de error con "Reintentar" y estado vacío.
- **Formularios**: reactive forms con las mismas reglas que el backend.
- **Rutas del panel**: reciben `:id` como `input()` (`withComponentInputBinding`).
