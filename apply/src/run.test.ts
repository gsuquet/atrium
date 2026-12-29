import { type Document, filesOf } from "@atrium/core";
import { describe, expect, it } from "vitest";
import {
  account,
  ExampleCloudflare,
  type Start,
  token,
} from "./example-cloudflare.test-support.ts";
import { run } from "./run.ts";

const today = "2026-12-29";
const storefront = "projects/shop/components/storefront.yaml";
const database = "projects/shop/resources/shop-db.yaml";
const address = "projects/shop/endpoints/shop.example.com.yaml";
const project = "projects/shop/project.yaml";
const retired = { since: "2026-12-01", until: "2026-12-31", by: "lea" };

const git: Record<string, Document> = {
  "platform.yaml": {
    domains: ["example.com"],
    first: "cheapest",
    limits: { projects: 5, cost: 25 },
    retiredDays: 30,
    reserved: ["atrium.example.com"],
    places: {
      cloudflare: {
        name: "Cloudflare",
        previews: true,
        offers: {
          "web-app": 0,
          service: 0,
          "background-job": 0,
          database: 0,
          "file-storage": 0,
          queue: 0,
          cache: 0,
        },
      },
      home: { name: "At home", home: true, offers: { service: 0 } },
    },
  },
  [project]: { owner: "lea", privacy: "public", runs: "cloudflare" },
  [storefront]: {
    type: "web-app",
    repository: "github.com/lea/storefront",
    runs: "cloudflare",
    uses: ["shop-db"],
  },
  [database]: { type: "database", gigabytes: 5, runs: "cloudflare" },
  [address]: { to: "storefront", openTo: "internet" },
};

const running: Start = {
  workers: [{ name: "storefront", project: "shop" }],
  databases: [{ name: "shop-db", project: "shop" }],
  domains: [{ address: "shop.example.com", worker: "storefront" }],
  apps: [
    { name: "one", project: "shop", worker: "storefront", rules: ["Atrium: platform"] },
    { name: "two", project: "shop", domain: "shop.example.com", rules: ["Atrium: internet"] },
  ],
};

const filesWith = (changes: Record<string, Document | undefined>) => {
  const all = Object.entries({ ...git, ...changes });
  const kept = all.filter((entry): entry is [string, Document] => entry[1] !== undefined);
  return new Map(Object.entries(filesOf(Object.fromEntries(kept))));
};

async function applied(
  cloudflare: ExampleCloudflare,
  changes: Record<string, Document | undefined> = {},
  change = true,
) {
  const lines: string[] = [];
  const isFine = await run({
    documents: filesWith(changes),
    today,
    account: { id: account, cloudflare: cloudflare.client() },
    change,
    say: (line) => lines.push(line),
  });
  return { isFine, text: lines.join("\n") };
}

const withFile = (path: string, more: Document) => ({ [path]: { ...git[path], ...more } });

describe("from nothing", () => {
  it("only shows what would change, unless it is asked to change it", async () => {
    const cloudflare = new ExampleCloudflare();
    const { isFine, text } = await applied(cloudflare, {}, false);
    expect(isFine).toBe(true);
    expect(cloudflare.changes).toEqual([]);
    expect(cloudflare.asked.every((asked) => asked.startsWith("GET "))).toBe(true);
    expect(text).toBe(
      [
        "What would change on Cloudflare. Nothing is changed.",
        "Project shop",
        "  Change: Make the Worker storefront",
        "  Change: Make the database shop-db",
        "  Change: Ask for a sign-in in front of storefront, its previews and its workers.dev address",
        "  Waits: storefront has no code yet: connect github.com/lea/storefront to the Worker storefront on Cloudflare",
        "  Waits: shop.example.com opens once storefront has its code",
      ].join("\n"),
    );
  });

  it("opens the address once the code is there, and then has nothing left to change", async () => {
    const cloudflare = new ExampleCloudflare();
    expect(await applied(cloudflare)).toMatchObject({ isFine: false });
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);

    cloudflare.deploy("storefront");
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: internet"]);
    expect(cloudflare.projectOf("shop-db")).toBe("shop");

    cloudflare.changes.length = 0;
    const { isFine, text } = await applied(cloudflare);
    expect(isFine).toBe(true);
    expect(text).toContain("Nothing to change");
    expect(cloudflare.changes).toEqual([]);
  });

  it("makes each type of resource, and marks it", async () => {
    const cloudflare = new ExampleCloudflare(running);
    const resources = Object.fromEntries(
      ["file-storage", "queue", "cache"].map((type) => [
        `projects/shop/resources/shop-${type}.yaml`,
        { type, runs: "cloudflare" },
      ]),
    );
    expect(await applied(cloudflare, resources)).toMatchObject({ isFine: true });
    for (const type of ["file-storage", "queue", "cache"]) {
      expect(cloudflare.projectOf(`shop-${type}`)).toBe("shop");
    }
    expect(await applied(cloudflare, resources)).toMatchObject({
      text: expect.stringContaining("Nothing to change"),
    });
  });
});

describe("who can open an address", () => {
  it.each([
    ["platform", "Atrium: platform"],
    ["sign-in", "Atrium: sign-in"],
    ["projects", "nobody"],
    ["nobody", "nobody"],
  ])("goes from the internet to %s", async (openTo, who) => {
    const cloudflare = new ExampleCloudflare(running);
    expect(await applied(cloudflare, withFile(address, { openTo }))).toMatchObject({
      isFine: true,
    });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual([who]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it("puts back a rule that somebody changed by hand", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      apps: [
        { name: "one", project: "shop", worker: "storefront", rules: ["Atrium: internet"] },
        { name: "two", project: "shop", domain: "shop.example.com", rules: [] },
      ],
    });
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: internet"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it("keeps an open address open at every moment while a Worker is handed over", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, apps: [] });
    await applied(cloudflare);
    const [first] = cloudflare.apps;
    expect(first?.domain).toBe("shop.example.com");
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: internet"]);
  });

  it("leaves an address that the platform keeps for itself", async () => {
    const cloudflare = new ExampleCloudflare(running);
    const { isFine, text } = await applied(cloudflare, {
      "projects/shop/endpoints/atrium.example.com.yaml": { to: "storefront", openTo: "sign-in" },
    });
    expect(isFine).toBe(true);
    expect(text).toContain("The platform keeps atrium.example.com for itself");
    expect(cloudflare.changes).toEqual([]);
  });
});

describe("what is retired", () => {
  it("closes it, keeps its data, and opens it again when it is brought back", async () => {
    const cloudflare = new ExampleCloudflare(running);
    expect(await applied(cloudflare, withFile(project, { retired }))).toMatchObject({
      isFine: true,
    });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["nobody"]);
    expect(cloudflare.databases).toHaveLength(1);
    expect(await applied(cloudflare, withFile(project, { retired }))).toMatchObject({
      text: expect.stringContaining("Nothing to change"),
    });

    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: internet"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it("never deletes data, also when it is not kept any more", async () => {
    const cloudflare = new ExampleCloudflare(running);
    const over = { ...retired, until: "2026-12-28" };
    const { text } = await applied(cloudflare, withFile(database, { retired: over }));
    expect(cloudflare.databases).toHaveLength(1);
    expect(text).toContain("The database shop-db was kept until 2026-12-28. Delete it by hand");
  });

  it("makes nothing for what was retired before it was made", async () => {
    const cloudflare = new ExampleCloudflare();
    await applied(cloudflare, withFile(project, { retired }));
    expect(cloudflare.changes).toEqual([]);
  });
});

describe("what Atrium did not make", () => {
  it.each<[string, Start, string]>([
    [
      "a Worker",
      { workers: [{ name: "storefront" }] },
      "The Worker storefront exists already, and Atrium did not make it. To hand it over, give it the tag atrium-project with the value shop",
    ],
    [
      "a Worker of another project",
      { workers: [{ name: "storefront", project: "blog" }] },
      "The Worker storefront belongs to the project blog",
    ],
    ["a database", { databases: [{ name: "shop-db" }] }, "The database shop-db exists already"],
    [
      "an address that leads to another Worker",
      {
        workers: [{ name: "storefront", project: "shop" }, { name: "other" }],
        domains: [{ address: "shop.example.com", worker: "other" }],
      },
      "shop.example.com leads to the Worker other",
    ],
    [
      "an address with DNS records",
      {
        workers: [{ name: "storefront", project: "shop" }],
        records: [{ name: "shop.example.com", type: "CNAME" }],
      },
      "shop.example.com leads somewhere else already",
    ],
    [
      "a sign-in of the address",
      { apps: [{ name: "By hand", domain: "shop.example.com/admin", rules: [] }] },
      "The sign-in “By hand” on Cloudflare is about shop.example.com",
    ],
    [
      "another address of the Worker",
      {
        workers: [{ name: "storefront", project: "shop" }],
        domains: [{ address: "www.example.com", worker: "storefront" }],
      },
      "www.example.com leads to storefront on Cloudflare, but not in Git",
    ],
    [
      "a route to the Worker",
      {
        workers: [{ name: "storefront", project: "shop" }],
        routes: [{ pattern: "example.com/shop/*", script: "storefront" }],
      },
      "example.com/shop/* leads to storefront on Cloudflare, but not in Git",
    ],
  ])("stops at %s", async (_, start, why) => {
    const cloudflare = new ExampleCloudflare(start);
    const { isFine, text } = await applied(cloudflare);
    expect(isFine).toBe(false);
    expect(text).toContain(`Stopped: ${why}`);
    expect(cloudflare.changes).toEqual([]);
  });

  it("still closes an address when something else of the project is stopped", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, databases: [{ name: "shop-db" }] });
    const { isFine } = await applied(cloudflare, withFile(address, { openTo: "nobody" }));
    expect(isFine).toBe(false);
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("leaves a sign-in that was made by hand in front of a Worker", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      apps: [
        { name: "By hand", worker: "storefront", rules: ["Atrium: sign-in"] },
        ...(running.apps ?? []).slice(1),
      ],
    });
    const { isFine, text } = await applied(cloudflare);
    expect(isFine).toBe(true);
    expect(text).toContain("The sign-in in front of storefront was made by hand");
    expect(cloudflare.changes).toEqual([]);
  });

  it("names what it made and Git does not ask for, and leaves it", async () => {
    const cloudflare = new ExampleCloudflare(running);
    const { text } = await applied(cloudflare, {
      [storefront]: undefined,
      [address]: undefined,
      [database]: undefined,
    });
    expect(cloudflare.changes).toEqual([]);
    expect(text).toContain("storefront of shop is on Cloudflare, but Git does not ask for it");
    expect(text).toContain("shop-db of shop is on Cloudflare, but Git does not ask for it");
    expect(text).toContain("shop.example.com leads to storefront, but Git does not ask for it");
  });
});

describe("what cannot be done", () => {
  it.each<[string, Record<string, Document | undefined>, Start, string]>([
    [
      "a background job",
      { ...withFile(storefront, { type: "background-job" }), [address]: undefined },
      {},
      "neither a web app nor a service",
    ],
    [
      "a ready-made image",
      { [storefront]: { type: "web-app", image: "ghcr.io/lea/shop:1.0.0", runs: "cloudflare" } },
      {},
      "it is a ready-made image",
    ],
    ["a missing policy", {}, { policies: [] }, "no policy called “Atrium: platform” that allows"],
    [
      "a policy that lets everyone in",
      {},
      { policies: [{ name: "Atrium: platform", decision: "bypass" }] },
      "no policy called “Atrium: platform” that allows",
    ],
    ["a domain of somebody else", {}, { zones: ["example.org"] }, "does not hold the domain"],
    [
      "a name that Cloudflare refuses",
      { "projects/shop/resources/Shop_Files.yaml": { type: "cache", runs: "cloudflare" } },
      {},
      "Shop_Files cannot be a name on Cloudflare",
    ],
    ["a mistake in a file", withFile(storefront, { type: "web" }), {}, `${storefront}: spec.type`],
  ])("stops at %s", async (_, changes, start, why) => {
    const cloudflare = new ExampleCloudflare(start);
    const { isFine, text } = await applied(cloudflare, changes);
    expect(isFine).toBe(false);
    expect(text).toContain(why);
    expect(cloudflare.changes).toEqual([]);
  });

  it("goes on with the other projects", async () => {
    const cloudflare = new ExampleCloudflare({ workers: [{ name: "storefront" }] });
    const { isFine } = await applied(cloudflare, {
      "projects/blog/project.yaml": { owner: "sam", privacy: "private", runs: "cloudflare" },
      "projects/blog/resources/blog-files.yaml": { type: "file-storage", runs: "cloudflare" },
    });
    expect(isFine).toBe(false);
    expect(cloudflare.projectOf("blog-files")).toBe("blog");
  });

  it("stops at the first refusal of Cloudflare, and says what is done", async () => {
    const cloudflare = new ExampleCloudflare({ refuses: "POST /access/apps" });
    const { isFine, text } = await applied(cloudflare);
    expect(isFine).toBe(false);
    expect(text).toContain("Done: Make the Worker storefront");
    expect(text).toContain("Failed: Ask for a sign-in in front of storefront");
    expect(text).toContain("Not allowed");
    expect(text).not.toContain(token);
  });

  it("reads only what Git or Atrium uses, so a storage that is switched off stops nothing", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, refuses: "GET /r2/buckets" });
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
  });
});

it("says what Git asks for when it has no key", async () => {
  const lines: string[] = [];
  const say = (line: string) => lines.push(line);
  const isFine = await run({ documents: filesWith({}), today, change: false, say });
  expect(isFine).toBe(true);
  expect(lines).toEqual([
    "What Git asks for. There is no key, so nothing was compared with Cloudflare.",
    "  Worker: storefront of shop",
    "  database: shop-db of shop",
    "  Address: shop.example.com leads to storefront, open to everyone on the internet, without a sign-in",
  ]);
});

it("keeps each text on one line, so that a file cannot give orders to the log", async () => {
  const lines: string[] = [];
  const say = (line: string) => lines.push(line);
  const changes = withFile(project, { runs: "x\n::add-mask::y" });
  await run({ documents: filesWith(changes), today, change: false, say });
  expect(lines.join("\n")).not.toMatch(/^\s*::/m);
});
