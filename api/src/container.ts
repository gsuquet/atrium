import { pretend } from "@atrium/adapters/pretend";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app.ts";

const root = "website/dist";
const app = createApp(pretend);
app.use(serveStatic({ root }));
app.get("*", serveStatic({ root, path: "index.html" }));

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) }, ({ port }) => {
  console.log(`Atrium listens on http://localhost:${port}`);
});
