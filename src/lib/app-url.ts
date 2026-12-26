const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The one public address of the app: used for links, the Origin check, and cookie security. */
export function appUrl(): URL {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is not set");
  const url = new URL(value);
  if (url.protocol !== "https:" && !LOCAL_HOSTS.has(url.hostname)) {
    throw new Error("APP_URL must use https unless it is this computer");
  }
  // Behind https there is a proxy. Someone must decide whether its client address can be
  // trusted, or the per-address limits on logins and orders would silently never apply.
  if (url.protocol === "https:" && !["0", "1"].includes(process.env.TRUST_PROXY ?? "")) {
    throw new Error("Set TRUST_PROXY=1 if your proxy adds x-forwarded-for, or TRUST_PROXY=0 to go without per-address limits");
  }
  return url;
}

export const linkTo = (path: string) => new URL(path, appUrl()).toString();
