import { openPretend } from "@atrium/adapters/pretend";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { createAtrium } from "./atrium.ts";

const root = "website/dist";
const { ATRIUM_PRETEND_PERSON: person, GITHUB_REPOSITORY: repository, PORT = 8787 } = process.env;
const atrium = createAtrium({ pretend: openPretend(person), repository });
const site = new Hono();
site.use(compress());
site.all("/api/*", (c) => atrium(c.req.raw));
site.use(serveStatic({ root }));
site.get("*", serveStatic({ root, path: "index.html" }));

serve({ fetch: site.fetch, port: Number(PORT) }, ({ port }) => {
  console.log(`Atrium listens on http://localhost:${port}`);
});
