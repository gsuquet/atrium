import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [solid()],
  publicDir: "../assets",
  server: { proxy: { "/api": "http://localhost:8787" } },
});
