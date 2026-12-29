import { type Adapters, status } from "@atrium/core";
import { Hono } from "hono";

export function createApp(adapters: Adapters) {
  const app = new Hono();
  app.get("/api/v1/status", async (c) => c.json({ ports: await status(adapters) }));
  return app;
}
