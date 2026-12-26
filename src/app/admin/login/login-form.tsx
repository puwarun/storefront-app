"use client";

import { Message } from "@/components/message";
import { useAction } from "@/components/use-action";
import { loginAction } from "../actions";

export function LoginForm() {
  const { run, busy, error } = useAction();
  return (
    // POST matters before the script loads: a plain submit would otherwise put the password in the address.
    <form
      method="post"
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(() => loginAction({ email: form.get("email"), password: form.get("password") }));
      }}
    >
      <label className="grid gap-1 font-semibold">อีเมล<input className="field font-normal" name="email" type="email" required autoComplete="username" /></label>
      <label className="grid gap-1 font-semibold">รหัสผ่าน<input className="field font-normal" name="password" type="password" required autoComplete="current-password" /></label>
      <Message error={error} />
      <button className="btn btn-main" disabled={busy}>{busy ? "กำลังตรวจ…" : "เข้าสู่ระบบ"}</button>
    </form>
  );
}
