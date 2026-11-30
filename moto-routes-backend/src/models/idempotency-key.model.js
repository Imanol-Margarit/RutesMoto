// Tabla: idempotency_keys. Una clave por usuario (user_id -> userId) y acción del cliente.
export const idempotencyKeyModel = {
  table: "idempotency_keys",
  columns: {
    id: "id",
    userId: "user_id",
    key: "idempotency_key",
    endpoint: "endpoint",
    requestHash: "request_hash",
    status: "status",
    statusCode: "status_code",
    responseBody: "response_body",
    expiresAt: "expires_at"
  }
};
