import { readFileSync } from "node:fs";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import type { createApp } from "./app.ts";

const headersIn = (rules: string) =>
  [...rules.matchAll(/^ +([\w-]+): (.+)$/gm)].map(([, name = "", value = ""]) => ({ name, value }));

const headers = headersIn(readFileSync(new URL("../../assets/_headers", import.meta.url), "utf8"));

export function withWebsite(api: ReturnType<typeof createApp>, root: string) {
  const app = new Hono();
  app.use(compress());
  app.use(async (c, next) => {
    await next();
    for (const { name, value } of headers) c.header(name, value);
  });
  app.route("/", api);
  app.use(serveStatic({ root }));
  app.get("/assets/*", (c) => c.notFound());
  app.get("*", serveStatic({ root, path: "index.html" }));
  return app;
}
