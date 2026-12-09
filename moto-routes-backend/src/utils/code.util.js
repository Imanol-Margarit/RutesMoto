import { randomBytes } from "node:crypto";

const randomCode = (bytes) => randomBytes(bytes).toString("hex").toUpperCase();

// Número de pedido: ORD-<AAAAMMDD>-<6 caracteres aleatorios> (fecha en UTC).
export function buildOrderNumber(date = new Date()) {
  return `ORD-${date.toISOString().slice(0, 10).replace(/-/g, "")}-${randomCode(3)}`;
}

// Localizador de la reserva/ticket: MR-<8 caracteres aleatorios>.
export function buildBookingCode() {
  return `MR-${randomCode(4)}`;
}

// Referencia del pago simulado: SIM-<12 caracteres aleatorios>.
export function buildPaymentRef() {
  return `SIM-${randomCode(6)}`;
}
