import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type Document, filesOf } from "@atrium/core";
import { afterEach, beforeEach, expect, it } from "vitest";
import { account, ExampleCloudflare, token } from "./example-cloudflare.test-support.ts";
import { start } from "./start.ts";

const settings = {
  CLOUDFLARE_ACCOUNT_ID: account,
  CLOUDFLARE_API_TOKEN: token,
};
let folder: string;
let lines: string[];

const platformWith = (offers: Document): Document => ({
  domains: ["example.com"],
  first: "cheapest",
  limits: { projects: 5, cost: 25 },
  retiredDays: 30,
  places: { cloudflare: { name: "Cloudflare", previews: true, offers } },
});

const write = (documents: Record<string, Document>) => {
  for (const [path, document] of Object.entries(filesOf(documents))) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), JSON.stringify(document));
  }
};

beforeEach(() => {
  lines = [];
  folder = mkdtempSync(join(tmpdir(), "atrium-"));
  write({
    "platform.yaml": platformWith({ database: 0 }),
    "projects/shop/project.yaml": { owner: "lea", privacy: "public", runs: "cloudflare" },
    "projects/shop/resources/shop-db.yaml": {
      type: "database",
      gigabytes: 5,
      runs: "cloudflare",
    },
  });
});
afterEach(() => rmSync(folder, { recursive: true }));

const started = async (
  args: string[],
  more: Record<string, string>,
  cloudflare?: ExampleCloudflare,
) =>
  start(args, more, { today: "2026-12-29", say: (line) => lines.push(line) }, () => {
    if (!cloudflare) throw new Error("Nobody may connect");
    return cloudflare.client();
  });

it("only reads Git without a key", async () => {
  expect(await started([folder], {})).toBe(true);
  expect(lines[0]).toContain("There is no key");
});

it.each<[string, Record<string, unknown>]>([
  ["cannot be read", { type: "databases" }],
  ["asks for what the platform does not offer", { type: "queue", runs: "cloudflare" }],
])("fails without a key when a file %s", async (_, spec) => {
  const path = join(folder, "projects/shop/resources/shop-more.yaml");
  const kind = { apiVersion: "atrium.gsuquet.com/v1alpha1", kind: "Resource" };
  writeFileSync(path, JSON.stringify({ ...kind, metadata: { name: "shop-more" }, spec }));
  expect(await started([folder], {})).toBe(false);
  expect(lines.join("\n")).toContain("Stopped:");
});

it("tells Atrium how each project ended, in GitHub Actions and with --change only", async () => {
  const inActions = { ...settings, GITHUB_ACTIONS: "true" };
  const reported = () => lines.filter((line) => line.startsWith("::"));
  await started([folder], inActions, new ExampleCloudflare());
  await started([folder, "--change"], settings, new ExampleCloudflare());
  expect(reported()).toEqual([]);
  await started([folder, "--change"], inActions, new ExampleCloudflare());
  expect(reported()).toEqual([`::notice title=atrium::{"failed":[],"waits":[]}`]);
});

it("fails when it cannot tell Atrium that so many addresses wait", async () => {
  const addresses = Array.from(
    { length: 70 },
    (_, index) => `${"a".repeat(60)}${index}.example.com`,
  );
  write({
    "platform.yaml": platformWith({ "web-app": 0, database: 0 }),
    "projects/shop/components/storefront.yaml": {
      type: "web-app",
      repository: "github.com/lea/storefront",
      runs: "cloudflare",
    },
    ...Object.fromEntries(
      addresses.map((name) => [
        `projects/shop/endpoints/${name}.yaml`,
        { to: "storefront", openTo: "internet" },
      ]),
    ),
  });
  const cloudflare = new ExampleCloudflare();
  expect(await started([folder, "--change"], settings, cloudflare)).toBe(true);
  const inActions = { ...settings, GITHUB_ACTIONS: "true" };
  expect(await started([folder, "--change"], inActions, cloudflare)).toBe(false);
  expect(lines.filter((line) => line.startsWith("::"))).toEqual([]);
});

it("changes nothing unless it is told to", async () => {
  const cloudflare = new ExampleCloudflare();
  expect(await started([folder], settings, cloudflare)).toBe(true);
  expect(cloudflare.changes).toEqual([]);
  expect(await started([folder, "--change"], settings, cloudflare)).toBe(true);
  expect(cloudflare.projectOf("shop-db")).toBe("shop");
});

it.each<[string, string[], Record<string, string>]>([
  ["Say which folder", [], {}],
  ["Set CLOUDFLARE_ACCOUNT_ID and", ["--change"], {}],
  ["Set CLOUDFLARE_ACCOUNT_ID and", [], { CLOUDFLARE_API_TOKEN: token }],
  ["CLOUDFLARE_ACCOUNT_ID is not an ID", [], { ...settings, CLOUDFLARE_ACCOUNT_ID: "../x" }],
  ["CLOUDFLARE_API_TOKEN is not a key", [], { ...settings, CLOUDFLARE_API_TOKEN: "a\nb" }],
])("refuses to start: %s", async (why, args, more) => {
  const all = why.startsWith("Say") ? args : [folder, ...args];
  await expect(started(all, more)).rejects.toThrow(why);
});
