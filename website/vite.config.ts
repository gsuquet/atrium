import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    cssCodeSplit: false,
    cssTarget: ["chrome123", "firefox120", "safari17.5"],
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "shared", minShareCount: 2, test: /website\/src\/(?!pages\/)/ },
            { name: "platform", minShareCount: 2, test: /website\/src\/pages\// },
          ],
        },
      },
    },
  },
  plugins: [solid()],
  publicDir: "../assets",
  server: { proxy: { "/api": "http://localhost:8787" } },
});
