import { UserError } from "./errors";

export type StockItem = { sku: string; unit: string };
export type StockLevel = StockItem & { available?: number; left?: number; size?: number; error?: string };

const down = () => new UserError("STOCK_DOWN", "ติดต่อระบบสต๊อกไม่ได้ ตรวจว่า stock-app เปิดอยู่ แล้วลองใหม่");

/** Null when the shop is not linked to stock-app. Throws on a wrong address, so a typo stops the server at startup. */
export function stockFromEnv() {
  const { STOCK_URL, STOCK_KEY } = process.env;
  if (!STOCK_URL || !STOCK_KEY) return null;
  const base = new URL(STOCK_URL);
  if (base.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(base.hostname)) throw new Error("STOCK_URL must be https unless it is on this computer");

  /** Refusals carry stock-app's own Thai message. Anything unclear is "down": the work may or may not have been done. */
  async function post<T>(path: string, body: unknown, timeout = 10_000): Promise<T> {
    let response: Response;
    let answer: { code?: unknown; message?: unknown } | null;
    try {
      response = await fetch(new URL(path, base), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${STOCK_KEY}` },
        body: JSON.stringify(body),
        redirect: "error", // never carry the key to another address
        cache: "no-store",
        signal: AbortSignal.timeout(timeout),
      });
      answer = await response.json();
    } catch {
      throw down();
    }
    if (response.ok) return answer as T;
    if (response.status < 500 && typeof answer?.code === "string" && typeof answer.message === "string") throw new UserError(answer.code, answer.message);
    throw down();
  }
  return {
    levels: async (items: StockItem[], timeout?: number) => (await post<{ items: StockLevel[] }>("/api/shop/stock", { items }, timeout)).items,
    issue: (i: { ref: string; seq: number; number: string; lines: (StockItem & { qty: number })[] }) => post<{ docNo: string }>("/api/shop/issue", i),
    giveBack: (i: { ref: string; seq: number; reason: string; final: boolean }) => post<{ docNo: string | null }>("/api/shop/return", i),
  };
}
export type Stock = NonNullable<ReturnType<typeof stockFromEnv>>;
