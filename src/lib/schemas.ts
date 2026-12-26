import { z } from "zod";

const uuid = z.uuid();
const satang = z.int().min(0).max(1_000_000_000);

export const cartLines = z.array(z.object({ variantId: uuid, quantity: z.int().min(1).max(99) })).max(100);
const seen = z.array(z.object({ variantId: uuid, priceSatang: satang })).max(100);
const recipient = z.object({ name: z.string().max(200), phone: z.string().max(40), address: z.string().max(1000), note: z.string().max(1000).optional() });

/** `website` is a trap: people never see the box, bots fill it in. */
export const placeOrderInput = z.object({ lines: cartLines, seen, recipient, idempotencyKey: uuid, website: z.string() });
export const orderRef = z.object({ orderId: uuid, token: z.string().max(100), version: z.int() });
export const editOrderInput = orderRef.extend({ lines: cartLines, seen, recipient });
