import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // `next dev` prints addresses and action arguments: order links, names, phones and home addresses.
  logging: { incomingRequests: { ignore: [/^\/o\//] }, serverFunctions: false },
  serverExternalPackages: ["sharp", "nodemailer", "@node-rs/argon2"],
  // Product photos are up to 10 MB. The extra room is for the form around them.
  experimental: { serverActions: { bodySizeLimit: "11mb" }, proxyClientMaxBodySize: "12mb" },
};

export default config;
