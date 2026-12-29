import { createServer } from "node:http";

export const FAKE_STOCK = { STOCK_URL: "http://127.0.0.1:3411", STOCK_KEY: "fake-key" };
type Line = { sku: string; unit: string; qty: number };

/**
 * Speaks the contract in stock-app's shop-link design over real HTTP. `have` is per SKU in the base unit, and `sizes` says how
 * many of those each "sku/unit" holds; a pair that is not there is unknown.
 */
export async function fakeStock(have: Record<string, number>, sizes: Record<string, number>) {
  const taken = new Map<string, Line[]>();
  const closed = new Set<string>();
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  /** Answer 500 after doing the work, as when the connection drops on the way back. */
  const flags = { loseAnswers: false, refuseReturns: false };
  const lastSeq = new Map<string, number>();
  const move = (lines: Line[], sign: 1 | -1) => lines.forEach((l) => { have[l.sku]! += sign * l.qty * sizes[`${l.sku}/${l.unit}`]!; });

  function handle(path: string, body: Record<string, unknown>): [number, unknown] {
    const ref = body.ref as string;
    if (path === "/api/shop/stock") {
      return [200, { items: (body.items as Line[]).map(({ sku, unit }) => {
        const [left, size] = [have[sku]!, sizes[`${sku}/${unit}`]];
        return size === undefined ? { sku, unit, error: `ไม่พบ SKU ${sku} ในระบบสต๊อก` } : { sku, unit, name: sku, available: Math.floor(left / size), left, size };
      }) }];
    }
    const seq = body.seq as number;
    if (!(seq >= (lastSeq.get(ref) ?? 1))) return [409, { code: "OUT_OF_ORDER", message: "มีคำขอที่ใหม่กว่า" }];
    const mine = taken.get(ref) ?? [];
    if (path === "/api/shop/return") {
      if (mine.length && flags.refuseReturns) return [409, { code: "BEFORE_COUNT", message: "มีผลนับที่อนุมัติแล้วหลังเวลานี้" }];
      lastSeq.set(ref, seq);
      move(mine, 1);
      taken.delete(ref);
      if (body.final) closed.add(ref);
      return [200, { docNo: mine.length ? "RV26-00001" : null }];
    }
    if (closed.has(ref)) return [409, { code: "CLOSED", message: "ออเดอร์นี้ยกเลิกไปแล้ว ตัดสต๊อกไม่ได้" }];
    const lines = body.lines as Line[];
    move(mine, 1);
    const need = new Map<string, number>();
    for (const l of lines) need.set(l.sku, (need.get(l.sku) ?? 0) + l.qty * sizes[`${l.sku}/${l.unit}`]!);
    const short = [...need].filter(([sku, n]) => n > have[sku]!).map(([sku]) => sku);
    if (short.length > 0) {
      move(mine, -1);
      return [409, { code: "INSUFFICIENT", message: `ของไม่พอ: ${short.join(" · ")}` }];
    }
    move(lines, -1);
    taken.set(ref, lines);
    lastSeq.set(ref, seq);
    return [200, { docNo: "IS26-00001" }];
  }

  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const body = JSON.parse(text);
    calls.push({ path: request.url!, body });
    let [status, answer] = request.headers.authorization === `Bearer ${FAKE_STOCK.STOCK_KEY}` ? handle(request.url!, body) : [401, { code: "BAD_KEY", message: "กุญแจเชื่อมสต๊อกใช้ไม่ได้ หรือถูกยกเลิกแล้ว" }];
    if (flags.loseAnswers) [status, answer] = [500, {}];
    response.writeHead(status, { "content-type": "application/json", connection: "close" }).end(JSON.stringify(answer));
  });
  const start = () => new Promise<void>((done) => server.listen(3411, "127.0.0.1", done));
  const stop = () => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); });
  await start();
  return { have, calls, flags, start, stop };
}
