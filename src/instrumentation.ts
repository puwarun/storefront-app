/** Runs once at startup. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { appUrl } = await import("@/lib/app-url");
  const { orderToken } = await import("@/lib/order-link");
  // A wrong configuration stops the server here instead of failing on the first order.
  appUrl();
  orderToken("startup-check", 1);
  const { stockFromEnv } = await import("@/lib/stock-client");
  stockFromEnv();
  const { sendAlerts } = await import("@/services/notifications");
  setInterval(sendAlerts, 60_000).unref();
  const { syncStock } = await import("@/services/stock");
  setInterval(syncStock, 60_000).unref();
}
