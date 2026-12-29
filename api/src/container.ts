import { openPretend } from "@atrium/adapters/pretend";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { createApp } from "./app.ts";

const root = "website/dist";
const app = new Hono();
app.use(compress());
app.route("/", createApp(openPretend(process.env.ATRIUM_PRETEND_PERSON)));
app.use(serveStatic({ root }));
app.get("*", serveStatic({ root, path: "index.html" }));

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) }, ({ port }) => {
  console.log(`Atrium listens on http://localhost:${port}`);
});
