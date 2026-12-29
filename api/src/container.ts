import { openPretend } from "@atrium/adapters/pretend";
import { serve } from "@hono/node-server";
import { createAtrium } from "./atrium.ts";
import { withWebsite } from "./website.ts";

const {
  ATRIUM_PRETEND_PERSON: person,
  GITHUB_REPOSITORY: repository,
  ATRIUM_HOST,
  PORT = 8787,
} = process.env;
const hostname = ATRIUM_HOST || "127.0.0.1";
const atrium = createAtrium({ pretend: openPretend(person), repository });
const site = withWebsite(atrium, "website/dist");

serve({ fetch: site.fetch, hostname, port: Number(PORT) }, ({ port }) => {
  console.log(`Atrium listens on http://localhost:${port}`);
});
