import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    cssCodeSplit: false,
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: "shared", minShareCount: 2, test: /website\/src/ }] },
      },
    },
  },
  plugins: [solid()],
  publicDir: "../assets",
  server: { proxy: { "/api": "http://localhost:8787" } },
});
