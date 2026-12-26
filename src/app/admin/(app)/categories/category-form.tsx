"use client";

import { useState } from "react";
import { Message } from "@/components/message";
import { useAction } from "@/components/use-action";
import type { Category } from "@/services/catalog";
import { saveCategoriesAction } from "../../actions";

type Row = { key: string; id?: string; name: string };
let rowKey = 0;
const toRows = (list: Category[]): Row[] => list.map((c) => ({ key: c.id, ...c }));

export function CategoryForm({ categories }: { categories: Category[] }) {
  const { run, busy, error, saved } = useAction();
  const [rows, setRows] = useState(() => toRows(categories));
  const swap = (i: number) => setRows((all) => all.map((r, n) => (n === i - 1 ? all[i]! : n === i ? all[i - 1]! : r)));
  return (
    <form className="grid gap-4" onSubmit={(event) => {
      event.preventDefault();
      // The answer carries the new ids. Without them, saving twice would add each new row twice.
      run(() => saveCategoriesAction(rows.map(({ id, name }) => ({ id, name }))), (list) => setRows(toRows(list)));
    }}>
      <ul className="grid gap-3">
        {rows.map((r, i) => (
          <li key={r.key} className="flex items-center gap-3">
            <input className="field" aria-label={`ชื่อหมวดหมู่ที่ ${i + 1}`} required maxLength={60} value={r.name}
              onChange={(e) => setRows((all) => all.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))} />
            <button type="button" className="link min-h-11 shrink-0" disabled={i === 0} aria-label={`เลื่อน ${r.name} ขึ้น`} onClick={() => swap(i)}>เลื่อนขึ้น</button>
            <button type="button" className="link min-h-11 shrink-0 text-chili" aria-label={`ลบ ${r.name}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>ลบ</button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-quiet justify-self-start" onClick={() => setRows((all) => [...all, { key: `new-${++rowKey}`, name: "" }])}>เพิ่มหมวดหมู่</button>
      <Message error={error} saved={saved} />
      <button className="btn btn-main justify-self-start" disabled={busy}>บันทึกหมวดหมู่</button>
    </form>
  );
}
