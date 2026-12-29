"use server";

import { after } from "next/server";
import { z } from "zod";
import { publicAction } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { cartLines, editOrderInput, orderRef, placeOrderInput } from "@/lib/schemas";
import { searchVariants } from "@/services/catalog";
import { sendAlerts } from "@/services/notifications";
import { cancelByCustomer, editOrder, placeOrder, quote } from "@/services/orders";
import { syncStock } from "@/services/stock";

export const quoteAction = publicAction(cartLines, ({ shopId }, lines) => quote(shopId, lines));

export const searchAction = publicAction(z.string().trim().min(1).max(100), ({ shopId }, q) => searchVariants(shopId, q));

export const placeOrderAction = publicAction(placeOrderInput, async (c, { website, ...input }) => {
  if (website) throw new UserError("BOT", "ส่งออเดอร์ไม่สำเร็จ กรุณาติดต่อร้านโดยตรง");
  const result = await placeOrder(c, input);
  // The customer gets an answer first. A slow mail server is not their problem.
  after(sendAlerts);
  return result;
});

export const editOrderAction = publicAction(editOrderInput, async (c, input) => {
  const result = await editOrder(c, input);
  after(sendAlerts);
  return result;
});

export const cancelOrderAction = publicAction(orderRef, async (c, input) => {
  await cancelByCustomer(c, input);
  after(syncStock);
  after(sendAlerts);
});
