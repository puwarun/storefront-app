import { createHmac, timingSafeEqual } from "node:crypto";

/** Computed from a secret, never stored: a copy of the database does not open anyone's order. */
export function orderToken(orderId: string, linkVersion: number): string {
  const secret = process.env.ORDER_LINK_SECRET ?? "";
  if (secret.length < 32) throw new Error("ORDER_LINK_SECRET is missing or too short: run pnpm init-env");
  return createHmac("sha256", secret).update(`${orderId}:${linkVersion}`).digest("base64url");
}

export function isOrderToken(token: string, orderId: string, linkVersion: number): boolean {
  const given = Buffer.from(token);
  const expected = Buffer.from(orderToken(orderId, linkVersion));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const orderPath = (orderId: string, token: string) => `/o/${orderId}/${token}`;
