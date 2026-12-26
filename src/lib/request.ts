import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getStaff, MAX_AGE, type Staff } from "@/auth/session";
import { appUrl } from "./app-url";

const COOKIE = "sid";

export async function setSessionCookie(token: string): Promise<void> {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl().protocol === "https:",
    path: "/",
    maxAge: MAX_AGE / 1000,
  });
}

export const getSessionToken = async () => (await cookies()).get(COOKIE)?.value ?? null;
export const clearSessionCookie = async () => void (await cookies()).delete(COOKIE);

/** Cached for one request, so a layout and its page share one lookup. */
export const currentStaff = cache(async (): Promise<Staff | null> => {
  const token = await getSessionToken();
  return token ? getStaff(token) : null;
});

export async function requireStaff(): Promise<Staff> {
  return (await currentStaff()) ?? redirect("/admin/login");
}

/** Null unless a trusted proxy reports it: anyone can send this header to a server without one. */
export async function clientIp(): Promise<string | null> {
  if (process.env.TRUST_PROXY !== "1") return null;
  // The last entry is the one our own proxy added.
  const ip = (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "";
  return isIP(ip) ? ip : null;
}
