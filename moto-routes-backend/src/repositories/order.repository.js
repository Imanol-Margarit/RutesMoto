import { pool } from "../config/db.js";
import { orderItemModel, orderModel, paymentModel } from "../models/order.model.js";
import { escapeLike } from "../utils/list-filters.js";

const toMoney = (value) => (value === null || value === undefined ? value : Number(value));

export const orderRepository = {
  async create({ orderNumber, userId, cartId, totalAmount, currency = "EUR" }, client = pool) {
    const { rows } = await client.query(
      `INSERT INTO ${orderModel.table} (order_number, user_id, cart_id, total_amount, currency)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id AS "_id", order_number AS "orderNumber", status`,
      [orderNumber, userId, cartId, totalAmount, currency]
    );
    return rows[0];
  },

  async updateStatus(orderId, status, client = pool) {
    await client.query(
      `UPDATE ${orderModel.table} SET status = $2, updated_at = NOW() WHERE id = $1`,
      [orderId, status]
    );
  },

  /** Copia una línea del carrito con el precio de este momento. Devuelve su id. */
  async addItem({ orderId, departureId, quantity, unitPrice, subtotal }, client = pool) {
    const { rows } = await client.query(
      `INSERT INTO ${orderItemModel.table} (order_id, departure_id, quantity, unit_price, subtotal)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id AS "_id"`,
      [orderId, departureId, quantity, unitPrice, subtotal]
    );
    return rows[0];
  },

  /**
   * Bloquea el pedido (FOR UPDATE) mientras dura la transacción: el pago y la caducidad del
   * mismo pedido no pueden ir a la vez. userId opcional (el webhook de Stripe no lo tendrá).
   * skipLocked: la tarea de caducidad salta los pedidos que otra transacción ya está tocando.
   */
  async lockById(orderId, { userId = null, skipLocked = false } = {}, client = pool) {
    const { rows } = await client.query(
      `SELECT id AS "_id", user_id AS "userId", status, total_amount AS "totalAmount"
       FROM ${orderModel.table}
       WHERE id = $1 AND ($2::uuid IS NULL OR user_id = $2::uuid) AND deleted_at IS NULL
       FOR UPDATE ${skipLocked ? "SKIP LOCKED" : ""}`,
      [orderId, userId]
    );
    return rows[0] ?? null;
  },

  /** Pedidos pendientes con alguna reserva cuyo plazo de pago ya ha vencido. */
  async findExpiredPendingIds(limit = 50, client = pool) {
    const { rows } = await client.query(
      `SELECT DISTINCT b.order_id AS "_id"
       FROM bookings AS b
       JOIN ${orderModel.table} AS o ON o.id = b.order_id
       WHERE b.status = 'pending_payment' AND b.expires_at < NOW() AND o.status = 'pending'
       LIMIT $1`,
      [limit]
    );
    return rows.map((row) => row._id);
  },

  /** Pago pendiente más reciente del pedido, bloqueado (o null). */
  async lockPendingPayment(orderId, client = pool) {
    const { rows } = await client.query(
      `SELECT id AS "_id", amount, status FROM ${paymentModel.table}
       WHERE order_id = $1 AND status = 'pending' AND deleted_at IS NULL
       ORDER BY created_at DESC LIMIT 1
       FOR UPDATE`,
      [orderId]
    );
    return rows[0] ?? null;
  },

  /** Cambia el estado de un pago. Al pasar a 'paid' guarda la fecha y la referencia del proveedor. */
  async updatePaymentStatus(paymentId, status, { transactionRef = null } = {}, client = pool) {
    await client.query(
      `UPDATE ${paymentModel.table}
       SET status = $2::varchar,
           transaction_ref = COALESCE($3, transaction_ref),
           paid_at = CASE WHEN $2::varchar = 'paid' THEN NOW() ELSE paid_at END,
           updated_at = NOW()
       WHERE id = $1`,
      [paymentId, status, transactionRef]
    );
  },

  /**
   * Datos de pago de un pedido para Stripe (sin bloquear): estado del pedido y del pago,
   * importes, PaymentIntent enlazado y si el plazo de alguna reserva pendiente ya venció.
   */
  async findStripePayment(orderId, userId = null, client = pool) {
    const { rows } = await client.query(
      `SELECT o.id AS "orderId", o.user_id AS "userId", o.status AS "orderStatus",
              o.total_amount AS "totalAmount", o.currency,
              p.id AS "paymentId", p.status AS "paymentStatus", p.amount,
              p.stripe_payment_intent_id AS "stripePaymentIntentId",
              p.idempotency_key AS "idempotencyKey",
              EXISTS (SELECT 1 FROM bookings AS b
                      WHERE b.order_id = o.id AND b.status = 'pending_payment' AND b.expires_at < NOW()) AS expired
       FROM ${orderModel.table} AS o
       LEFT JOIN LATERAL (
         SELECT * FROM ${paymentModel.table}
         WHERE order_id = o.id AND deleted_at IS NULL
         ORDER BY created_at DESC LIMIT 1
       ) AS p ON TRUE
       WHERE o.id = $1 AND ($2::uuid IS NULL OR o.user_id = $2::uuid) AND o.deleted_at IS NULL`,
      [orderId, userId]
    );
    const row = rows[0];
    return row ? { ...row, totalAmount: Number(row.totalAmount), amount: toMoney(row.amount) } : null;
  },

  /**
   * Guarda la clave de idempotencia del pago SOLO si aún no tenía (atómico: dos peticiones
   * a la vez acaban usando la misma). Devuelve la clave que ha quedado guardada.
   */
  async assignIdempotencyKey(paymentId, key, client = pool) {
    const { rows } = await client.query(
      `UPDATE ${paymentModel.table} SET idempotency_key = $2, updated_at = NOW()
       WHERE id = $1 AND idempotency_key IS NULL
       RETURNING idempotency_key AS "idempotencyKey"`,
      [paymentId, key]
    );
    if (rows[0]) return rows[0].idempotencyKey;

    const existing = await client.query(
      `SELECT idempotency_key AS "idempotencyKey" FROM ${paymentModel.table} WHERE id = $1`,
      [paymentId]
    );
    return existing.rows[0]?.idempotencyKey ?? null;
  },

  /**
   * Enlaza el PaymentIntent al pago SOLO si no tenía otro (o ya era este). Atómico.
   * Devuelve false si el pago ya estaba enlazado a un PaymentIntent distinto.
   */
  async linkPaymentIntent(paymentId, paymentIntentId, client = pool) {
    const { rowCount } = await client.query(
      `UPDATE ${paymentModel.table}
       SET stripe_payment_intent_id = $2, provider = 'stripe', updated_at = NOW()
       WHERE id = $1 AND (stripe_payment_intent_id IS NULL OR stripe_payment_intent_id = $2)`,
      [paymentId, paymentIntentId]
    );
    return rowCount > 0;
  },

  /** PaymentIntent de Stripe del pedido (o null). */
  async findPaymentIntentId(orderId, client = pool) {
    const { rows } = await client.query(
      `SELECT stripe_payment_intent_id AS "id" FROM ${paymentModel.table}
       WHERE order_id = $1 AND stripe_payment_intent_id IS NOT NULL
       ORDER BY created_at DESC LIMIT 1`,
      [orderId]
    );
    return rows[0]?.id ?? null;
  },

  /** Stripe cobró un pedido que ya no se podía confirmar: el pago queda 'refunded'. */
  async markRefunded(orderId, paymentIntentId, reason, client = pool) {
    await client.query(
      `UPDATE ${paymentModel.table}
       SET status = 'refunded', transaction_ref = COALESCE(transaction_ref, $2),
           error_message = $3, updated_at = NOW()
       WHERE order_id = $1 AND stripe_payment_intent_id = $2`,
      [orderId, paymentIntentId, reason]
    );
  },

  /** Marca 'failed' los pagos pendientes del pedido (caducidad). */
  async failPendingPayments(orderId, client = pool) {
    await client.query(
      `UPDATE ${paymentModel.table} SET status = 'failed', updated_at = NOW()
       WHERE order_id = $1 AND status = 'pending'`,
      [orderId]
    );
  },

  async createPayment({ orderId, amount, currency = "EUR", method, provider, transactionRef, status }, client = pool) {
    const { rows } = await client.query(
      `INSERT INTO ${paymentModel.table} (order_id, amount, currency, method, provider, transaction_ref, status, paid_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::varchar, CASE WHEN $7::varchar = 'paid' THEN NOW() END)
       RETURNING id AS "_id"`,
      [orderId, amount, currency, method, provider, transactionRef, status]
    );
    return rows[0];
  },

  /** Pedido (del usuario, si se indica) con sus líneas, pago y reservas (o null). */
  async findByIdForUser(orderId, userId = null, client = pool) {
    const { rows } = await client.query(
      `SELECT o.id AS "_id", o.order_number AS "orderNumber", o.status,
              o.total_amount AS "totalAmount", o.currency, o.created_at AS "createdAt",
              (SELECT MIN(pb.expires_at) FROM bookings AS pb
               WHERE pb.order_id = o.id AND pb.status = 'pending_payment') AS "expiresAt",
              (SELECT json_build_object(
                        '_id', p.id, 'amount', p.amount, 'method', p.method, 'provider', p.provider,
                        'transactionRef', p.transaction_ref, 'status', p.status, 'paidAt', p.paid_at)
               FROM ${paymentModel.table} AS p
               WHERE p.order_id = o.id AND p.deleted_at IS NULL
               ORDER BY p.created_at DESC LIMIT 1) AS payment,
              COALESCE((
                SELECT json_agg(json_build_object(
                         '_id', oi.id, 'quantity', oi.quantity, 'unitPrice', oi.unit_price, 'subtotal', oi.subtotal,
                         'bookingCode', b.booking_code, 'bookingStatus', b.status,
                         'departure', json_build_object('_id', d.id, 'startDatetime', d.start_datetime, 'endDatetime', d.end_datetime),
                         'route', json_build_object('_id', r.id, 'title', r.title, 'slug', r.slug)
                       ) ORDER BY oi.created_at)
                FROM ${orderItemModel.table} AS oi
                JOIN departures AS d ON d.id = oi.departure_id
                JOIN rutas AS r ON r.id = d.ruta_id
                LEFT JOIN bookings AS b ON b.order_item_id = oi.id AND b.deleted_at IS NULL
                WHERE oi.order_id = o.id AND oi.deleted_at IS NULL
              ), '[]'::json) AS items
       FROM ${orderModel.table} AS o
       WHERE o.id = $1 AND ($2::uuid IS NULL OR o.user_id = $2::uuid) AND o.deleted_at IS NULL`,
      [orderId, userId]
    );
    const order = rows[0];
    if (!order) return null;

    // json_build_object devuelve NUMERIC como número, pero total_amount llega como texto.
    return {
      ...order,
      totalAmount: toMoney(order.totalAmount),
      payment: order.payment ? { ...order.payment, amount: toMoney(order.payment.amount) } : null,
      items: order.items.map((item) => ({ ...item, unitPrice: toMoney(item.unitPrice), subtotal: toMoney(item.subtotal) }))
    };
  },

  /**
   * Panel: pedidos con cliente, pago y líneas, los más recientes primero.
   * Filtros: status y search (nº de pedido, email o nombre del cliente).
   * hostUserId: si llega (rol host), solo los pedidos con alguna línea de sus rutas y solo esas líneas.
   */
  async findAllForPanel(filters = {}, { hostUserId = null } = {}) {
    const params = [];
    const add = (value) => {
      params.push(value);
      return `$${params.length}`;
    };
    const hostParam = hostUserId ? add(hostUserId) : null;
    const where = ["o.deleted_at IS NULL"];
    if (hostParam) where.push(`EXISTS (${hostItemsExists(hostParam)})`);
    if (filters.status !== undefined) where.push(`o.status = ${add(filters.status)}`);
    if (filters.search) {
      const pattern = add(`%${escapeLike(filters.search)}%`);
      where.push(`(o.order_number ILIKE ${pattern} OR u.email ILIKE ${pattern}
                   OR (u.first_name || ' ' || u.last_name) ILIKE ${pattern})`);
    }
    const { rows } = await pool.query(
      `${panelOrderSelect(hostParam)} WHERE ${where.join(" AND ")} ORDER BY o.created_at DESC`,
      params
    );
    return rows.map(toPanelOrder);
  },

  /** Panel: un pedido (con las mismas reglas de host que findAllForPanel) o null. */
  async findByIdForPanel(orderId, { hostUserId = null } = {}) {
    const params = [orderId];
    const hostParam = hostUserId ? (params.push(hostUserId), "$2") : null;
    const { rows } = await pool.query(
      `${panelOrderSelect(hostParam)}
       WHERE o.id = $1 AND o.deleted_at IS NULL${hostParam ? ` AND EXISTS (${hostItemsExists(hostParam)})` : ""}`,
      params
    );
    return rows[0] ? toPanelOrder(rows[0]) : null;
  }
};

// ── Panel de pedidos ─────────────────────────────────────────────────────────

// Rutas del host (rutas.host_id -> hosts.user_id = usuario de la sesión). "r" es la ruta de la línea.
const hostRoutesCondition = (param) => `r.host_id IN (SELECT h.id FROM hosts AS h WHERE h.user_id = ${param})`;

// ¿El pedido "o" tiene alguna línea de las rutas del host?
const hostItemsExists = (param) => `
  SELECT 1 FROM ${orderItemModel.table} AS oi
  JOIN departures AS d ON d.id = oi.departure_id
  JOIN rutas AS r ON r.id = d.ruta_id
  WHERE oi.order_id = o.id AND oi.deleted_at IS NULL AND ${hostRoutesCondition(param)}`;

// Pedido con cliente, último pago y líneas (con su reserva). Si hostParam, solo las líneas del host.
const panelOrderSelect = (hostParam) => `
  SELECT o.id AS "_id", o.order_number AS "orderNumber", o.status,
         o.total_amount AS "totalAmount", o.currency,
         o.created_at AS "createdAt", o.updated_at AS "updatedAt",
         json_build_object('_id', u.id, 'firstName', u.first_name, 'lastName', u.last_name, 'email', u.email) AS "user",
         (SELECT json_build_object(
                   '_id', p.id, 'amount', p.amount, 'currency', p.currency, 'method', p.method,
                   'provider', p.provider, 'status', p.status, 'transactionRef', p.transaction_ref,
                   'stripePaymentIntentId', p.stripe_payment_intent_id, 'errorMessage', p.error_message,
                   'paidAt', p.paid_at)
          FROM ${paymentModel.table} AS p
          WHERE p.order_id = o.id AND p.deleted_at IS NULL
          ORDER BY p.created_at DESC LIMIT 1) AS payment,
         COALESCE((
           SELECT json_agg(json_build_object(
                    '_id', oi.id, 'quantity', oi.quantity, 'unitPrice', oi.unit_price, 'subtotal', oi.subtotal,
                    'bookingCode', b.booking_code, 'bookingStatus', b.status, 'expiresAt', b.expires_at,
                    'departure', json_build_object('_id', d.id, 'sku', d.sku,
                                                   'startDatetime', d.start_datetime, 'endDatetime', d.end_datetime),
                    'route', json_build_object('_id', r.id, 'title', r.title, 'slug', r.slug)
                  ) ORDER BY oi.created_at)
           FROM ${orderItemModel.table} AS oi
           JOIN departures AS d ON d.id = oi.departure_id
           JOIN rutas AS r ON r.id = d.ruta_id
           LEFT JOIN bookings AS b ON b.order_item_id = oi.id AND b.deleted_at IS NULL
           WHERE oi.order_id = o.id AND oi.deleted_at IS NULL${hostParam ? ` AND ${hostRoutesCondition(hostParam)}` : ""}
         ), '[]'::json) AS items
  FROM ${orderModel.table} AS o
  JOIN users AS u ON u.id = o.user_id`;

// itemsTotal: suma de las líneas devueltas (para un host, solo lo que corresponde a sus rutas).
function toPanelOrder(row) {
  const items = row.items.map((item) => ({ ...item, unitPrice: toMoney(item.unitPrice), subtotal: toMoney(item.subtotal) }));
  return {
    ...row,
    totalAmount: toMoney(row.totalAmount),
    itemsTotal: Math.round(items.reduce((sum, item) => sum + item.subtotal, 0) * 100) / 100,
    payment: row.payment ? { ...row.payment, amount: toMoney(row.payment.amount) } : null,
    items
  };
}
