-- =====================================================
-- MOTO ROUTES - base de datos completa
-- Solo la estructura de las tablas. Los datos de ejemplo están en src/seeders/seed.js.
-- =====================================================

-- =====================================================
-- MOTO ROUTES - esquema PostgreSQL
-- Convenciones (igual que el ejemplo TicketMaster):
--   id UUID, created_at, updated_at, deleted_at (soft delete),
--   is_active (on/off), status (estado propio), slug (URL amigable).
-- Tablas: roles, users, hosts, categories, locations,
--         rutas, rutas_images, departures, comments, wishlists, carts, cart_items, idempotency_keys
-- =====================================================

-- EXTENSION PARA UUID
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =====================================================
-- ROLES
-- =====================================================
CREATE TABLE roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name VARCHAR(50) NOT NULL UNIQUE,
    slug VARCHAR(50) NOT NULL UNIQUE,
    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL
);

-- =====================================================
-- USERS
-- =====================================================
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    role_id UUID NOT NULL,

    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    avatar_url TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_users_role
        FOREIGN KEY (role_id)
        REFERENCES roles(id)
);

CREATE INDEX idx_users_role ON users (role_id);

-- =====================================================
-- HOSTS (guías / organizadores de rutas)
-- Cada host puede estar ligado a un único usuario.
-- =====================================================
CREATE TABLE hosts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID UNIQUE,

    name VARCHAR(100) NOT NULL,
    slug VARCHAR(120) NOT NULL UNIQUE,
    biography TEXT,

    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive', 'suspended')),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_hosts_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE SET NULL
);

-- =====================================================
-- CATEGORIES (tipo de ruta: Curvas, Paisaje, Off-road...)
-- =====================================================
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name VARCHAR(60) NOT NULL UNIQUE,
    slug VARCHAR(80) NOT NULL UNIQUE,
    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL
);

-- =====================================================
-- LOCATIONS (ciudad, región y país, con coordenadas)
-- =====================================================
CREATE TABLE locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    city VARCHAR(100) NOT NULL,
    region VARCHAR(100),
    country VARCHAR(100) NOT NULL,
    slug VARCHAR(255) NOT NULL UNIQUE,

    address VARCHAR(255),
    postal_code VARCHAR(20),

    latitude DECIMAL(9,6) CHECK (latitude BETWEEN -90 AND 90),
    longitude DECIMAL(9,6) CHECK (longitude BETWEEN -180 AND 180),

    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive')),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL
);

-- =====================================================
-- RUTAS
-- =====================================================
CREATE TABLE rutas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    host_id UUID,
    category_id UUID,
    location_id UUID,

    title VARCHAR(120) NOT NULL,
    slug VARCHAR(160) NOT NULL UNIQUE,
    description VARCHAR(500),

    distance_km DECIMAL(6,2) NOT NULL
        CHECK (distance_km >= 0),

    difficulty VARCHAR(20) NOT NULL
        CHECK (difficulty IN ('facil', 'media', 'dificil')),

    surface VARCHAR(20) NOT NULL DEFAULT 'asfalto'
        CHECK (surface IN ('asfalto', 'mixto', 'tierra')),

    start_point VARCHAR(200),

    estimated_minutes INTEGER
        CHECK (estimated_minutes > 0),

    status VARCHAR(20) NOT NULL DEFAULT 'publicada'
        CHECK (status IN ('borrador', 'publicada', 'archivada')),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_rutas_host
        FOREIGN KEY (host_id)
        REFERENCES hosts(id)
        ON DELETE SET NULL,

    CONSTRAINT fk_rutas_category
        FOREIGN KEY (category_id)
        REFERENCES categories(id)
        ON DELETE SET NULL,

    CONSTRAINT fk_rutas_location
        FOREIGN KEY (location_id)
        REFERENCES locations(id)
        ON DELETE SET NULL
);

CREATE INDEX idx_rutas_host ON rutas (host_id);
CREATE INDEX idx_rutas_category ON rutas (category_id);
CREATE INDEX idx_rutas_location ON rutas (location_id);

-- =====================================================
-- RUTAS IMAGES
-- Varias imágenes por ruta. Como mucho una principal por ruta.
-- =====================================================
CREATE TABLE rutas_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    ruta_id UUID NOT NULL,

    image_url TEXT NOT NULL,
    alt_text VARCHAR(255),

    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_rutas_images_ruta
        FOREIGN KEY (ruta_id)
        REFERENCES rutas(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_rutas_images_ruta ON rutas_images (ruta_id);

-- Solo una imagen principal por ruta (ignora las borradas).
CREATE UNIQUE INDEX uq_rutas_images_primary
    ON rutas_images (ruta_id)
    WHERE is_primary AND deleted_at IS NULL;

-- =====================================================
-- DEPARTURES (salidas programadas de una ruta)
-- Las fechas van con zona horaria (TIMESTAMPTZ) para no
-- perder el desfase al guardar fechas con +01:00.
-- =====================================================
CREATE TABLE departures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    ruta_id UUID NOT NULL,

    slug VARCHAR(200) NOT NULL,

    sku VARCHAR(40) NOT NULL UNIQUE,

    start_datetime TIMESTAMPTZ NOT NULL,
    end_datetime TIMESTAMPTZ NOT NULL,

    capacity INTEGER NOT NULL
        CHECK (capacity > 0),

    booked_participants INTEGER NOT NULL DEFAULT 0
        CHECK (booked_participants >= 0),

    price NUMERIC(10,2) NOT NULL DEFAULT 0
        CHECK (price >= 0),

    status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'full', 'cancelled', 'completed')),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT uq_departure_slug
        UNIQUE (ruta_id, slug),

    CONSTRAINT chk_departure_dates
        CHECK (end_datetime > start_datetime),

    CONSTRAINT chk_departure_seats
        CHECK (booked_participants <= capacity),

    CONSTRAINT fk_departures_ruta
        FOREIGN KEY (ruta_id)
        REFERENCES rutas(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_departures_ruta ON departures (ruta_id);
CREATE INDEX idx_departures_start ON departures (start_datetime);

-- =====================================================
-- IMÁGENES DE OTRAS ENTIDADES (misma estructura que rutas_images)
-- =====================================================

CREATE TABLE hosts_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    host_id UUID NOT NULL,

    image_url TEXT NOT NULL,
    alt_text VARCHAR(255),

    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_hosts_images_hosts
        FOREIGN KEY (host_id)
        REFERENCES hosts(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_hosts_images_hosts ON hosts_images (host_id);

CREATE UNIQUE INDEX uq_hosts_images_primary
    ON hosts_images (host_id)
    WHERE is_primary AND deleted_at IS NULL;

CREATE TABLE categories_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    category_id UUID NOT NULL,

    image_url TEXT NOT NULL,
    alt_text VARCHAR(255),

    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_categories_images_categories
        FOREIGN KEY (category_id)
        REFERENCES categories(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_categories_images_categories ON categories_images (category_id);

CREATE UNIQUE INDEX uq_categories_images_primary
    ON categories_images (category_id)
    WHERE is_primary AND deleted_at IS NULL;

CREATE TABLE locations_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    location_id UUID NOT NULL,

    image_url TEXT NOT NULL,
    alt_text VARCHAR(255),

    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_locations_images_locations
        FOREIGN KEY (location_id)
        REFERENCES locations(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_locations_images_locations ON locations_images (location_id);

CREATE UNIQUE INDEX uq_locations_images_primary
    ON locations_images (location_id)
    WHERE is_primary AND deleted_at IS NULL;




-- Refresh tokens (7 días). Solo se guarda el hash SHA-256, nunca el token en claro.
-- status: active (se puede usar) o revoked (logout, rotación o reutilización detectada).
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    status VARCHAR(10) NOT NULL DEFAULT 'active',
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at TIMESTAMP NULL,

    CONSTRAINT refresh_tokens_status_check
        CHECK (status IN ('active', 'revoked')),

    CONSTRAINT fk_refresh_tokens_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens (expires_at);

-- Access tokens (1 h). Lista blanca: se guardan todos al emitirlos, solo el hash SHA-256.
-- Cada access está enlazado al refresh que lo generó: al revocar el refresh se revoca también su access.
CREATE TABLE access_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    refresh_token_id UUID NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    status VARCHAR(10) NOT NULL DEFAULT 'active',
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at TIMESTAMP NULL,

    CONSTRAINT access_tokens_status_check
        CHECK (status IN ('active', 'revoked')),

    CONSTRAINT fk_access_tokens_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_access_tokens_refresh
        FOREIGN KEY (refresh_token_id)
        REFERENCES refresh_tokens(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_access_tokens_user ON access_tokens (user_id);
CREATE INDEX idx_access_tokens_refresh ON access_tokens (refresh_token_id);

-- Perfil de cada usuario (tabla propia, como en la referencia).
CREATE TABLE profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL UNIQUE,

    phone VARCHAR(30),
    bio VARCHAR(2000),

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_profiles_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

-- =====================================================
-- COMMENTS (opiniones de los usuarios sobre una ruta)
-- Relaciones: N comentarios -> 1 ruta, N comentarios -> 1 usuario.
-- Un usuario solo puede tener un comentario vivo por ruta.
-- =====================================================
CREATE TABLE comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    ruta_id UUID NOT NULL,
    user_id UUID NOT NULL,

    rating SMALLINT NOT NULL
        CHECK (rating BETWEEN 1 AND 5),
    content VARCHAR(1000) NOT NULL,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_comments_ruta
        FOREIGN KEY (ruta_id)
        REFERENCES rutas(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_comments_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_comments_ruta ON comments (ruta_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_comments_user ON comments (user_id);

CREATE UNIQUE INDEX uq_comments_ruta_user
    ON comments (ruta_id, user_id)
    WHERE deleted_at IS NULL;

-- =====================================================
-- WISHLISTS (rutas guardadas como favoritas por un usuario)
-- Tabla intermedia N:M entre users y rutas.
-- Una ruta solo puede estar una vez (viva) en la lista de cada usuario.
-- =====================================================
CREATE TABLE wishlists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL,
    ruta_id UUID NOT NULL,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT fk_wishlists_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_wishlists_ruta
        FOREIGN KEY (ruta_id)
        REFERENCES rutas(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_wishlists_user ON wishlists (user_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_wishlists_ruta ON wishlists (ruta_id);

CREATE UNIQUE INDEX uq_wishlists_user_ruta
    ON wishlists (user_id, ruta_id)
    WHERE deleted_at IS NULL;

-- =====================================================
-- CARTS (carrito de cada usuario, separado de los futuros orders)
-- Un usuario solo tiene un carrito 'active'. En el checkout futuro pasará
-- a 'converted' (carrito -> order + order_items -> payment -> bookings).
-- =====================================================
CREATE TABLE carts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL,

    status VARCHAR(20) NOT NULL DEFAULT 'active',

    -- Bloqueo optimista: sube en 1 con cada cambio del carrito. El cliente envía la
    -- versión que está viendo (If-Match) y, si no coincide, el cambio se rechaza con 409.
    version INTEGER NOT NULL DEFAULT 1,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT carts_version_check
        CHECK (version > 0),

    CONSTRAINT carts_status_check
        CHECK (status IN ('active', 'converted', 'abandoned')),

    CONSTRAINT fk_carts_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX uq_carts_user_active
    ON carts (user_id)
    WHERE status = 'active' AND deleted_at IS NULL;

-- =====================================================
-- CART ITEMS (una salida concreta -departure- con su número de plazas)
-- El precio NO se guarda: se lee siempre de la salida y lo calcula el backend.
-- Una salida solo puede estar una vez (viva) en cada carrito: si se repite, se suma la cantidad.
-- =====================================================
CREATE TABLE cart_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    cart_id UUID NOT NULL,
    departure_id UUID NOT NULL,

    quantity INTEGER NOT NULL DEFAULT 1,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,

    CONSTRAINT cart_items_quantity_check
        CHECK (quantity > 0),

    CONSTRAINT fk_cart_items_cart
        FOREIGN KEY (cart_id)
        REFERENCES carts(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_cart_items_departure
        FOREIGN KEY (departure_id)
        REFERENCES departures(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_cart_items_cart ON cart_items (cart_id, created_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_cart_items_departure ON cart_items (departure_id);

CREATE UNIQUE INDEX uq_cart_items_cart_departure
    ON cart_items (cart_id, departure_id)
    WHERE deleted_at IS NULL;

-- =====================================================
-- IDEMPOTENCY KEYS (evitan aplicar dos veces la misma petición)
-- El cliente envía una cabecera Idempotency-Key única por acción. La primera vez se
-- ejecuta y se guarda la respuesta; si llega otra vez la misma clave, se devuelve la
-- respuesta guardada sin repetir la operación. Caducan a las 24 h.
-- =====================================================
CREATE TABLE idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL,

    idempotency_key VARCHAR(100) NOT NULL,
    endpoint VARCHAR(200) NOT NULL,
    request_hash CHAR(64) NOT NULL,

    status VARCHAR(20) NOT NULL DEFAULT 'processing',
    status_code INTEGER NULL,
    response_body JSONB NULL,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '24 hours'),

    CONSTRAINT idempotency_keys_status_check
        CHECK (status IN ('processing', 'completed')),

    CONSTRAINT uq_idempotency_keys_user_key
        UNIQUE (user_id, idempotency_key),

    CONSTRAINT fk_idempotency_keys_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

CREATE INDEX idx_idempotency_keys_expires ON idempotency_keys (expires_at);

-- Índices de la tienda pública: filtros del catálogo, búsqueda por slug y salidas próximas.
CREATE INDEX IF NOT EXISTS idx_rutas_catalogue ON rutas (status, is_active) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_rutas_slug ON rutas (slug);
CREATE INDEX IF NOT EXISTS idx_rutas_distance ON rutas (distance_km) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories (slug);
CREATE INDEX IF NOT EXISTS idx_hosts_slug ON hosts (slug);
CREATE INDEX IF NOT EXISTS idx_locations_slug ON locations (slug);
CREATE INDEX IF NOT EXISTS idx_departures_ruta_start ON departures (ruta_id, start_datetime) WHERE deleted_at IS NULL;

