import { cloudflareTest } from "@cloudflare/vitest-plugin";
import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "core", include: ["core/src/**/*.test.ts"] } },
      { test: { name: "adapters", include: ["adapters/src/**/*.test.ts"] } },
      { test: { name: "apply", include: ["apply/src/**/*.test.ts"] } },
      {
        test: {
          name: "api-container",
          include: ["api/test/{app,atrium}.test.ts", "api/test/container/*.test.ts"],
        },
      },
      { test: { name: "limits", include: ["api/test/*.limits.ts"] } },
      {
        plugins: [
          cloudflareTest({
            miniflare: { d1Databases: ["PASSKEYS", "INDEX"] },
            wrangler: { configPath: "./api/wrangler.jsonc" },
          }),
        ],
        test: {
          name: "api-worker",
          include: ["api/test/*.test.ts"],
        },
      },
      {
        plugins: [solid()],
        test: {
          name: "website",
          environment: "jsdom",
          include: ["website/{src,test}/**/*.test.{ts,tsx}"],
        },
      },
    ],
  },
});
