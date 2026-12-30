import { createPretend } from "@atrium/adapters/pretend";
import { expect, it } from "vitest";
import { createApp } from "../../src/app.ts";
import { withWebsite } from "../../src/website.ts";

const { adapters } = createPretend();
const { fetch: api } = createApp(() => ({ adapters, who: { name: "lea", agent: false } }));

it("sends every page, file and answer with the headers that the website has on Cloudflare", async () => {
  const app = withWebsite(api, "assets");
  for (const address of ["/logo/atrium-16.svg", "/projects/shop", "/api/v1/me", "/api/nothing"]) {
    const { headers } = await app.request(address);
    expect([address, headers.get("X-Content-Type-Options")]).toEqual([address, "nosniff"]);
    expect(headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(headers.get("Content-Security-Policy")).toContain("default-src 'self'");
  }
});

it("answers a file, and leaves the API to the API", async () => {
  const app = withWebsite(api, "assets");
  expect((await app.request("/logo/atrium-16.svg")).status).toBe(200);
  expect((await app.request("/api/v1/me")).status).toBe(200);
  expect((await app.request("/api/nothing")).status).toBe(404);
});

it("answers the API before the website is built", async () => {
  const app = withWebsite(api, "nowhere");
  expect((await app.request("/api/v1/me")).status).toBe(200);
  const { status, headers } = await app.request("/");
  expect(status).toBe(404);
  expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
});

it("does not answer a page for a file of an older release", async () => {
  const app = withWebsite(api, "website");
  expect((await app.request("/projects/shop")).status).toBe(200);
  expect((await app.request("/assets/Activity-old.js")).status).toBe(404);
});
