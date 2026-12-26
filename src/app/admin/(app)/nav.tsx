"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAction } from "@/components/use-action";
import { logoutAction } from "../actions";

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const current = usePathname().startsWith(href);
  return (
    <Link href={href} aria-current={current ? "page" : undefined}
      className="flex min-h-11 shrink-0 items-center rounded-t-md px-3 font-semibold hover:bg-white/10 aria-[current]:bg-tag aria-[current]:text-ink">
      {children}
    </Link>
  );
}

export function LogoutButton() {
  const { run, busy } = useAction();
  return <button className="min-h-11 px-2 underline underline-offset-4" disabled={busy} onClick={() => run(() => logoutAction(undefined))}>ออกจากระบบ</button>;
}
