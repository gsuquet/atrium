import { openPretend } from "@atrium/adapters/pretend";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { withWebsite } from "./website.ts";

const app = withWebsite(createApp(openPretend(process.env.ATRIUM_PRETEND_PERSON)), "website/dist");

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) }, ({ port }) => {
  console.log(`Atrium listens on http://localhost:${port}`);
});
