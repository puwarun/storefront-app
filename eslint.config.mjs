import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", ".superpowers/**", "data/**", "playwright-report/**", "test-results/**"] },
  ...next,
  ...typescript,
  {
    // Screens go through services, which always take a shop id. They never query directly.
    files: ["src/app/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["@/db", "@/db/*", "**/db/*"], message: "เรียกผ่าน src/services เท่านั้น" }] }],
    },
  },
];

export default config;
