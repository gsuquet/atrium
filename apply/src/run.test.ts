import { type Document, filesOf } from "@atrium/core";
import { describe, expect, it } from "vitest";
import {
  account,
  ExampleCloudflare,
  type Start,
  token,
} from "./example-cloudflare.test-support.ts";
import { run } from "./run.ts";

const usualPolicies: NonNullable<Start["policies"]> = [
  { name: "Atrium: internet", decision: "bypass" },
  { name: "Atrium: platform", decision: "allow" },
  { name: "Atrium: sign-in", decision: "allow" },
];

type App = NonNullable<Start["apps"]>[number];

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
  const { isFine, report } = await run({
    documents: filesWith(changes),
    today,
    account: { id: account, cloudflare: cloudflare.client() },
    change,
    say: (line) => lines.push(line),
  });
  return { isFine, report, text: lines.join("\n") };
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
        "  Change: Ask for a sign-in in front of storefront, its previews and its workers.dev address",
        "  Change: Make the database shop-db",
        "  Waits: storefront has no code yet: connect github.com/lea/storefront to the Worker storefront on Cloudflare",
        "  Waits: shop.example.com opens once storefront has its code",
      ].join("\n"),
    );
  });

  it("opens the address once the code is there, and then has nothing left to change", async () => {
    const cloudflare = new ExampleCloudflare();
    expect(await applied(cloudflare)).toMatchObject({
      isFine: true,
      report: { failed: [], waits: ["shop.example.com"] },
    });
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);

    cloudflare.deploy("storefront");
    expect(await applied(cloudflare)).toMatchObject({
      isFine: true,
      report: { failed: [], waits: [] },
    });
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
    cloudflare.watch = () => {
      expect(["everyone", "Atrium: internet"]).toContain(
        cloudflare.whoOpens("shop.example.com")[0],
      );
    };
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it("opens nothing more when a policy lost its name, and closes nothing either", async () => {
    const cloudflare = new ExampleCloudflare(running);
    const policy = cloudflare.policies.find(({ name }) => name === "Atrium: internet");
    if (policy) policy.name = "Renamed";
    const { isFine, text } = await applied(cloudflare);
    expect(isFine).toBe(false);
    expect(text).toContain("exactly one policy called “Atrium: internet” that bypasses");
    expect(cloudflare.changes).toEqual([]);
  });

  it("puts back a path that somebody opened by hand in its own sign-in", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      apps: [
        {
          name: "one",
          project: "shop",
          worker: "storefront",
          alsoOpens: "/admin",
          rules: ["Atrium: platform"],
        },
        ...(running.apps ?? []).slice(1),
      ],
    });
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
    expect(cloudflare.apps[0]?.destinations).toEqual([
      { type: "worker", worker_id: cloudflare.workers[0]?.id },
    ]);
  });

  it("switches an address on again that somebody switched off", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      domains: [{ address: "shop.example.com", worker: "storefront", off: true }],
    });
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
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

describe("an address that moves to another component", () => {
  const admin = "projects/shop/components/admin.yaml";
  const files = { [admin]: { ...git[storefront], repository: "github.com/lea/admin" } };
  const both = (openTo: string, hasCode = true): Start => ({
    ...running,
    workers: [
      { name: "storefront", project: "shop" },
      { name: "admin", project: "shop", hasCode },
    ],
    apps: [
      { name: "one", project: "shop", worker: "storefront", rules: ["Atrium: platform"] },
      { name: "two", project: "shop", domain: "shop.example.com", rules: [`Atrium: ${openTo}`] },
      { name: "three", project: "shop", worker: "admin", rules: ["Atrium: platform"] },
    ],
  });
  const now = (cloudflare: ExampleCloudflare) =>
    `${cloudflare.leadsTo("shop.example.com")}: ${cloudflare.whoOpens("shop.example.com")}`;

  it.each([
    ["platform", "internet"],
    ["internet", "platform"],
    ["internet", "internet"],
  ])("never gives one component the audience of the other, from %s to %s", async (from, openTo) => {
    const cloudflare = new ExampleCloudflare(both(from));
    const seen = new Set<string>();
    cloudflare.watch = () => seen.add(now(cloudflare));
    const changes = { ...files, ...withFile(address, { to: "admin", openTo }) };
    expect(await applied(cloudflare, changes)).toMatchObject({ isFine: true });
    expect(now(cloudflare)).toBe(`admin: Atrium: ${openTo}`);
    const fine = [
      `storefront: Atrium: ${from}`,
      "storefront: nobody",
      "admin: nobody",
      `admin: Atrium: ${openTo}`,
    ];
    const narrowed = from === "internet" ? ["storefront: Atrium: platform"] : [];
    expect([...fine, ...narrowed]).toEqual(expect.arrayContaining([...seen]));
    expect(await applied(cloudflare, changes)).toMatchObject({
      text: expect.not.stringContaining("Change:"),
    });
  });

  it("does not open the old component when the move fails", async () => {
    const cloudflare = new ExampleCloudflare({
      ...both("platform"),
      refuses: "PUT /workers/domains",
    });
    const changes = { ...files, ...withFile(address, { to: "admin" }) };
    expect(await applied(cloudflare, changes)).toMatchObject({ isFine: false });
    expect(now(cloudflare)).toBe("storefront: nobody");
    cloudflare.refuses = undefined;
    expect(await applied(cloudflare, changes)).toMatchObject({ isFine: true });
    expect(now(cloudflare)).toBe("admin: Atrium: internet");
  });

  it("does not open the old component when something else is stopped", async () => {
    const cloudflare = new ExampleCloudflare({
      ...both("platform"),
      databases: [{ name: "shop-db" }],
    });
    await applied(cloudflare, { ...files, ...withFile(address, { to: "admin" }) });
    expect(now(cloudflare)).toBe("storefront: Atrium: platform");
  });

  it("closes to others at once, also when the new component has no code yet", async () => {
    const cloudflare = new ExampleCloudflare(both("internet", false));
    const changes = { ...files, ...withFile(address, { to: "admin", openTo: "platform" }) };
    expect(await applied(cloudflare, changes)).toMatchObject({
      report: { failed: [], waits: ["shop.example.com"] },
    });
    expect(now(cloudflare)).toBe("storefront: Atrium: platform");
  });

  it("goes on with the old component until the new one has its code", async () => {
    const cloudflare = new ExampleCloudflare(both("internet", false));
    await applied(cloudflare, { ...files, ...withFile(address, { to: "admin" }) });
    expect(now(cloudflare)).toBe("storefront: Atrium: internet");
  });
});

describe("each change is asked for once", () => {
  const changesIn = (text: string) =>
    text.split("\n").flatMap((line) => (line.includes("Change:") ? [line.trim()] : []));

  it.each<[string, Record<string, Document>, Start, string[]]>([
    [
      "an address opens to fewer people",
      withFile(address, { openTo: "platform" }),
      {},
      ["Change: Let everyone on the platform open shop.example.com"],
    ],
    [
      "the policy for fewer people is missing",
      withFile(address, { openTo: "sign-in" }),
      {
        policies: [
          { name: "Atrium: internet", decision: "bypass" },
          { name: "Atrium: platform", decision: "allow" },
        ],
      },
      ["Change: Close shop.example.com"],
    ],
    [
      "a Worker was open to more people",
      {},
      {
        apps: [
          { name: "one", project: "shop", worker: "storefront", rules: ["Atrium: internet"] },
          ...(running.apps ?? []).slice(1),
        ],
      },
      [
        "Change: Ask for a sign-in in front of storefront, its previews and its workers.dev address",
      ],
    ],
    [
      "an address moves",
      {
        "projects/shop/components/admin.yaml": { ...git[storefront] },
        ...withFile(address, { to: "admin" }),
      },
      {
        workers: [
          { name: "storefront", project: "shop" },
          { name: "admin", project: "shop" },
        ],
        apps: [
          ...(running.apps ?? []),
          { name: "three", project: "shop", worker: "admin", rules: ["Atrium: platform"] },
        ],
      },
      [
        "Change: Close shop.example.com",
        "Change: Lead shop.example.com to admin",
        "Change: Let everyone on the internet, without a sign-in open shop.example.com",
      ],
    ],
  ])("when %s", async (_, changes, start, expected) => {
    const cloudflare = new ExampleCloudflare({ ...running, ...start });
    expect(changesIn((await applied(cloudflare, changes, false)).text)).toEqual(expected);
  });
});

describe("a Worker that is handed over", () => {
  const unguarded = { ...running, apps: [] };

  it.each(["nobody", "projects"])("may lead to an address that opens to %s", async (openTo) => {
    const cloudflare = new ExampleCloudflare(unguarded);
    const { isFine, text } = await applied(cloudflare, withFile(address, { openTo }));
    expect(isFine).toBe(true);
    expect(text.includes("closed on the internet")).toBe(openTo === "projects");
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it("may have several addresses", async () => {
    const cloudflare = new ExampleCloudflare({
      ...unguarded,
      domains: [
        { address: "shop.example.com", worker: "storefront" },
        { address: "www.example.com", worker: "storefront" },
      ],
    });
    const more = { "projects/shop/endpoints/www.example.com.yaml": git[address] };
    expect(await applied(cloudflare, more)).toMatchObject({ isFine: true });
    expect(cloudflare.whoOpens("www.example.com")).toEqual(["Atrium: internet"]);
  });

  it("stops when its address belongs to another component in Git", async () => {
    const cloudflare = new ExampleCloudflare({
      ...unguarded,
      workers: [
        { name: "storefront", project: "shop" },
        { name: "admin", project: "shop", hasCode: false },
      ],
    });
    const { text } = await applied(cloudflare, {
      "projects/shop/components/admin.yaml": { ...git[storefront] },
      ...withFile(address, { to: "admin" }),
    });
    expect(text).toContain("shop.example.com leads to storefront on Cloudflare, and Git does not");
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["everyone"]);
  });

  it("does not stop at another address when its sign-in was there before", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      domains: [
        { address: "shop.example.com", worker: "storefront" },
        { address: "old.example.com", worker: "storefront" },
      ],
      apps: [
        { name: "one", project: "shop", worker: "storefront", rules: [] },
        ...(running.apps ?? []).slice(1),
      ],
    });
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
    expect(cloudflare.whoOpens("old.example.com")).toEqual(["Atrium: platform"]);
  });

  it("keeps the sign-in that somebody made for its previews", async () => {
    const byHand = { name: "By hand", worker: "storefront", previews: true, rules: [] };
    const cloudflare = new ExampleCloudflare({
      ...running,
      apps: [...(running.apps ?? []), byHand],
    });
    const { isFine, text } = await applied(cloudflare);
    expect(isFine).toBe(true);
    expect(text).toContain("The sign-in “By hand” on the previews");
    expect(cloudflare.changes).toEqual([]);
    expect((await applied(new ExampleCloudflare(running))).text).not.toContain("on the previews");
  });
});

describe("what is next to the project", () => {
  it("is fine while another project waits for its code", async () => {
    const blog = {
      "projects/blog/project.yaml": { ...git[project] },
      "projects/blog/components/blog.yaml": { ...git[storefront], uses: [] },
    };
    const { isFine, report, text } = await applied(new ExampleCloudflare(running), blog);
    expect({ isFine, report }).toEqual({ isFine: true, report: { failed: [], waits: [] } });
    expect(text).toContain("Waits: blog has no code yet");
  });

  it("tells which project is stopped, which one failed, and which one is fine", async () => {
    const other = (name: string, resource: Document) => ({
      [`projects/${name}/project.yaml`]: { ...git[project] },
      [`projects/${name}/resources/${name}-more.yaml`]: resource,
    });
    const cloudflare = new ExampleCloudflare({ ...running, refuses: "POST /queues" });
    const { isFine, report } = await applied(cloudflare, {
      ...other("art", { type: "databases" }),
      ...other("blog", { type: "queue", runs: "cloudflare" }),
    });
    expect({ isFine, report }).toEqual({
      isFine: false,
      report: { failed: ["art", "blog"], waits: [] },
    });
  });

  it("tells nothing about the projects when the platform has a mistake", async () => {
    const files = withFile("platform.yaml", { retiredDays: "x" });
    const { isFine, report } = await applied(new ExampleCloudflare(running), files);
    expect({ isFine, report }).toEqual({ isFine: false, report: undefined });
  });

  it("does not mind a route on another address of the same domain", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      workers: [{ name: "storefront", project: "shop" }, { name: "other" }],
      routes: [{ pattern: "other.example.com/*", script: "other" }],
    });
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
    expect(cloudflare.changes).toEqual([]);
  });

  it("sees a bucket that nobody marked, next to resources of other types", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, buckets: [{ name: "shop-files" }] });
    const { isFine, text } = await applied(cloudflare, {
      "projects/shop/resources/shop-files.yaml": { type: "file-storage", runs: "cloudflare" },
    });
    expect(isFine).toBe(false);
    expect(text).toContain("The bucket shop-files exists already, and Atrium did not make it");
  });
});

describe("names", () => {
  it.each([
    ["component", "a".repeat(64), "use 1 to 63"],
    ["file-storage", "ab", "use 3 to 63"],
    ["queue", "a".repeat(64), "use 1 to 63"],
  ])("stops at a %s that Cloudflare cannot name", async (type, name, why) => {
    const path = type === "component" ? "components" : "resources";
    const file = type === "component" ? { ...git[storefront] } : { type, runs: "cloudflare" };
    const cloudflare = new ExampleCloudflare(running);
    const { text } = await applied(cloudflare, { [`projects/shop/${path}/${name}.yaml`]: file });
    expect(text).toContain(`Stopped: ${name} cannot be a name on Cloudflare: ${why}`);
  });

  it("takes a short name where Cloudflare does", async () => {
    const cloudflare = new ExampleCloudflare(running);
    const short = { "projects/shop/resources/ab.yaml": { type: "queue", runs: "cloudflare" } };
    expect(await applied(cloudflare, short)).toMatchObject({ isFine: true });
    expect(cloudflare.projectOf("ab")).toBe("shop");
  });
});

describe("closing comes first", () => {
  const closed = withFile(address, { openTo: "nobody" });

  it("narrows a Worker that is open to everyone, also when the project is stopped", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      databases: [{ name: "shop-db" }],
      apps: [
        { name: "one", project: "shop", worker: "storefront", rules: ["Atrium: internet"] },
        ...(running.apps ?? []).slice(1),
      ],
    });
    expect(await applied(cloudflare)).toMatchObject({ isFine: false });
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it.each<[string, Record<string, Document | undefined>]>([
    ["another file of the project has a mistake", withFile(database, { type: "data" })],
    [
      "the component runs somewhere else now",
      withFile(storefront, { type: "service", runs: "home" }),
    ],
  ])("closes an address when %s", async (_, changes) => {
    const cloudflare = new ExampleCloudflare(running);
    await applied(cloudflare, { ...changes, ...closed });
    expect(cloudflare.leadsTo("shop.example.com")).toBeUndefined();
  });

  it("closes an address when the project became private", async () => {
    const cloudflare = new ExampleCloudflare(running);
    expect(await applied(cloudflare, withFile(project, { privacy: "private" }))).toMatchObject({
      isFine: false,
    });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("narrows an address when something else of the project is stopped", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, databases: [{ name: "shop-db" }] });
    await applied(cloudflare, withFile(address, { openTo: "platform" }));
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: platform"]);
  });

  it("closes an address whose narrower policy is missing", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      policies: [
        { name: "Atrium: internet", decision: "bypass" },
        { name: "Atrium: platform", decision: "allow" },
      ],
    });
    expect(await applied(cloudflare, withFile(address, { openTo: "sign-in" }))).toMatchObject({
      isFine: false,
    });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("closes in every project, also when an earlier one fails", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, refuses: "POST /r2/buckets" });
    const { isFine, text } = await applied(cloudflare, {
      ...closed,
      "projects/blog/project.yaml": { owner: "sam", privacy: "private", runs: "cloudflare" },
      "projects/blog/resources/blog-files.yaml": { type: "file-storage", runs: "cloudflare" },
    });
    expect(isFine).toBe(false);
    expect(text).toContain("The rest of blog is not done");
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it.each<[string, Start]>([
    [
      "an address that somebody led to another Worker",
      {
        workers: [{ name: "storefront", project: "shop" }, { name: "other" }],
        domains: [{ address: "shop.example.com", worker: "other" }],
      },
    ],
    [
      "a route to another Worker",
      {
        workers: [{ name: "storefront", project: "shop" }, { name: "other" }],
        routes: [{ pattern: "shop.example.com/*", script: "other" }],
      },
    ],
    ["a Worker that lost its tag", { workers: [{ name: "storefront" }] }],
  ])("never opens %s by closing it", async (_, start) => {
    const cloudflare = new ExampleCloudflare({ ...running, ...start });
    await applied(cloudflare, closed);
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("says that it cannot close what it did not make", async () => {
    const cloudflare = new ExampleCloudflare({
      workers: [{ name: "storefront", project: "shop" }, { name: "other" }],
      domains: [{ address: "shop.example.com", worker: "other" }],
    });
    const { isFine, text } = await applied(cloudflare, closed);
    expect(isFine).toBe(false);
    expect(text).toContain("shop.example.com still leads to the Worker other");
    expect(cloudflare.leadsTo("shop.example.com")).toBe("other");
  });

  it("puts a sign-in in front of a Worker that a failed run left without one", async () => {
    const cloudflare = new ExampleCloudflare({
      workers: [{ name: "storefront", project: "shop" }],
      databases: [{ name: "shop-db" }],
    });
    expect(await applied(cloudflare)).toMatchObject({ isFine: false });
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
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

  it("says when a Worker is not kept any more, and when it is not marked", async () => {
    const over = withFile(storefront, { retired: { ...retired, until: "2026-12-28" } });
    const { text } = await applied(new ExampleCloudflare(running), over);
    expect(text).toContain("The Worker storefront was kept until 2026-12-28");
    const unmarked = new ExampleCloudflare({ workers: [{ name: "storefront" }] });
    expect(await applied(unmarked, over)).toMatchObject({ isFine: false });
    expect(unmarked.whoReaches("storefront")).toEqual(["everyone"]);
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
      "www.example.com leads to storefront on Cloudflare, and Git does not open it there",
    ],
    [
      "an address of the Worker that Git leads to another component",
      {
        workers: [
          { name: "storefront", project: "shop" },
          { name: "admin", project: "shop", hasCode: true },
        ],
        domains: [{ address: "shop.example.com", worker: "admin" }],
        apps: [{ name: "Of blog", project: "blog", domain: "shop.example.com", rules: [] }],
      },
      "The sign-in Of blog belongs to the project blog",
    ],
    [
      "an address that the platform keeps",
      {
        workers: [{ name: "storefront", project: "shop" }],
        domains: [{ address: "atrium.example.com", worker: "storefront" }],
      },
      "atrium.example.com leads to storefront on Cloudflare, and Git does not open it there",
    ],
    [
      "a route of another Worker on the address",
      {
        workers: [{ name: "storefront", project: "shop" }],
        routes: [{ pattern: "*.example.com/*", script: "other" }],
      },
      "*.example.com/* leads to the Worker other on Cloudflare",
    ],
    [
      "a route to the Worker",
      {
        workers: [{ name: "storefront", project: "shop" }],
        routes: [{ pattern: "example.com/shop/*", script: "storefront" }],
      },
      "The route example.com/shop/* leads to storefront",
    ],
  ])("stops at %s", async (_, start, why) => {
    const cloudflare = new ExampleCloudflare(start);
    const { isFine, text } = await applied(cloudflare);
    expect(isFine).toBe(false);
    expect(text).toContain(`Stopped: ${why}`);
    expect(cloudflare.whoOpens("shop.example.com")).not.toContain("Atrium: internet");
    expect(cloudflare.whoReaches("storefront")).not.toContain("Atrium: internet");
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
    [
      "a missing policy",
      {},
      { policies: [] },
      "exactly one policy called “Atrium: platform” that allows",
    ],
    [
      "a policy that lets everyone in",
      {},
      { policies: [{ name: "Atrium: platform", decision: "bypass" }] },
      "exactly one policy called “Atrium: platform” that allows",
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
    expect(text).toContain("Done: shop: Make the Worker storefront");
    expect(text).toContain("Failed: shop: Ask for a sign-in in front of storefront");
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
  const { isFine } = await run({ documents: filesWith({}), today, change: false, say });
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

describe("nobody comes in who should not", () => {
  const adminPath = "projects/shop/components/admin.yaml";
  const moved = { [adminPath]: { ...git[storefront] }, ...withFile(address, { to: "admin" }) };
  const noDoors: Start = { ...running, apps: [] };
  const [workerApp, addressApp] = running.apps as [App, App];
  const by = (name: string, more: Partial<App>): App => ({
    name,
    rules: ["Atrium: internet"],
    ...more,
  });
  const team: Start["policies"] = [
    { name: "Atrium: internet", decision: "bypass" },
    { name: "Atrium: platform", decision: "allow" },
    { name: "Team", decision: "allow" },
  ];

  it("does not open the old component when a moved address had a policy made by hand", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      policies: team,
      databases: [{ name: "shop-db" }],
      apps: [workerApp, { ...addressApp, rules: ["Team"] }],
    });
    await applied(cloudflare, moved);
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Team"]);
  });

  it("takes a policy made by hand away when the address stays with its component", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      policies: team,
      apps: [workerApp, { ...addressApp, rules: ["Team"] }],
    });
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: internet"]);
  });

  it.each<[string, Record<string, Document | undefined>]>([
    ["leads to a component without code now", moved],
    ["is not in Git any more", { [address]: undefined }],
  ])("closes the address of a retired component when it %s", async (_, changes) => {
    const cloudflare = new ExampleCloudflare(running);
    await applied(cloudflare, { ...changes, ...withFile(storefront, { retired }) });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("opens the address of a retired component again for the next one", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      workers: [
        { name: "storefront", project: "shop" },
        { name: "admin", project: "shop" },
      ],
    });
    await applied(cloudflare, { ...moved, ...withFile(storefront, { retired }) });
    expect(cloudflare.leadsTo("shop.example.com")).toBe("admin");
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: internet"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["nobody"]);
  });

  it.each<[string, Start]>([
    ["is stopped", { databases: [{ name: "shop-db" }] }],
    ["fails", { databases: [], refuses: "POST /d1/database" }],
  ])("puts sign-ins in front of what has none, also when the project %s", async (_, start) => {
    const cloudflare = new ExampleCloudflare({ ...noDoors, ...start });
    expect(await applied(cloudflare, withFile(address, { openTo: "platform" }))).toMatchObject({
      isFine: false,
    });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: platform"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it.each(["platform", "projects"])(
    "narrows an address to %s when another file has a mistake",
    async (openTo) => {
      const cloudflare = new ExampleCloudflare(running);
      const mistake = withFile(database, { type: "data" });
      await applied(cloudflare, { ...mistake, ...withFile(address, { openTo }) });
      const expected = openTo === "platform" ? "Atrium: platform" : "nobody";
      expect(cloudflare.whoOpens("shop.example.com")).toEqual([expected]);
    },
  );

  it("closes an address whose component runs somewhere else now", async () => {
    const cloudflare = new ExampleCloudflare(running);
    await applied(cloudflare, {
      ...withFile(storefront, { type: "service", runs: "home" }),
      ...withFile(address, { openTo: "platform" }),
    });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("leaves a sign-in alone that covers two Workers, also with the tag", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      workers: [
        { name: "storefront", project: "shop" },
        { name: "admin", project: "shop" },
      ],
      apps: [{ ...workerApp, others: ["admin"] }, addressApp],
    });
    const admin = { ...git[storefront], retired };
    const { isFine, text } = await applied(cloudflare, { [adminPath]: admin });
    expect(isFine).toBe(false);
    expect(text).toContain("admin is retired, but the sign-in “one” still lets people in");
    expect(cloudflare.whoReaches("admin")).toEqual(["Atrium: platform"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it("does not take the sign-in of one path for the one of the whole address", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      apps: [workerApp, { ...addressApp, domain: "shop.example.com/admin" }],
    });
    const { isFine, text } = await applied(cloudflare);
    expect(isFine).toBe(false);
    expect(text).toContain("The sign-in “two” on Cloudflare is about shop.example.com");
    expect(cloudflare.changes).toEqual([]);
  });

  it.each<[string, Partial<App>]>([
    ["its workers.dev address", { domain: "storefront.me.workers.dev" }],
    ["one of its previews", { domain: "main-storefront.me.workers.dev" }],
    ["all its previews", { domain: "*-storefront.me.workers.dev/*" }],
    ["its previews as a Worker", { worker: "storefront", previews: true }],
    ["its address", { domain: "shop.example.com" }],
    ["all of the domain", { domain: "*.example.com" }],
    ["the Worker", { worker: "storefront" }],
  ])("says when a sign-in made by hand keeps a retired Worker open at %s", async (_, where) => {
    const start = { ...running, apps: [by("By hand", where)] };
    const files = { ...withFile(storefront, { retired }), [address]: undefined };
    const { isFine, text } = await applied(new ExampleCloudflare(start), files);
    expect(isFine).toBe(false);
    expect(text).toContain("storefront is retired, but the sign-in “By hand” still lets people in");
    const shut = { ...running, apps: [by("By hand", { ...where, rules: [] })] };
    expect((await applied(new ExampleCloudflare(shut), files)).text).not.toContain("By hand");
  });

  it("does not mind the sign-in of another Worker", async () => {
    const other = by("Other", { domain: "other.me.workers.dev" });
    const cloudflare = new ExampleCloudflare({
      ...running,
      apps: [...(running.apps ?? []), other],
    });
    expect((await applied(cloudflare)).text).not.toContain("Other");
    const files = withFile(storefront, { retired });
    expect((await applied(cloudflare, files)).text).not.toContain("Other");
  });

  it("mentions a sign-in made by hand on the workers.dev address of a running Worker", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      apps: [...(running.apps ?? []), by("By hand", { domain: "storefront.me.workers.dev" })],
    });
    expect(await applied(cloudflare)).toMatchObject({
      isFine: true,
      text: expect.stringContaining("Left alone: The sign-in “By hand”"),
    });
  });

  it("makes a new address only once its sign-in is there", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, domains: [], apps: [] });
    cloudflare.watch = () =>
      expect(cloudflare.whoOpens("shop.example.com")).not.toContain("everyone");
    const files = withFile(address, { openTo: "platform" });
    expect(await applied(cloudflare, files)).toMatchObject({ isFine: true });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: platform"]);
  });

  it("makes a Worker without previews and without a workers.dev address", async () => {
    const cloudflare = new ExampleCloudflare({ refuses: "POST /d1/database" });
    await applied(cloudflare);
    expect(cloudflare.workers[0]?.subdomain).toMatchObject({
      enabled: false,
      previews_enabled: false,
    });
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it("does not go on with a project whose address did not close", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, refuses: "PUT /access/apps" });
    const { isFine } = await applied(cloudflare, {
      ...withFile(address, { openTo: "platform" }),
      "projects/shop/resources/shop-queue.yaml": { type: "queue", runs: "cloudflare" },
    });
    expect(isFine).toBe(false);
    expect(cloudflare.queues).toEqual([]);
  });

  it("does not open an address under one of another project", async () => {
    const files = {
      "projects/blog/project.yaml": { ...git[project] },
      "projects/blog/components/blog.yaml": { ...git[storefront], uses: [] },
      "projects/blog/endpoints/login.shop.example.com.yaml": { to: "blog", openTo: "internet" },
    };
    const cloudflare = new ExampleCloudflare(running);
    expect((await applied(cloudflare, files)).text).toContain(
      "Stopped: shop.example.com belongs to another project",
    );
    expect(cloudflare.changes).toEqual([]);
  });

  it("does not take two policies of one name for the right one", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      policies: [...team, { name: "Atrium: platform", decision: "allow" }],
    });
    const { isFine, text } = await applied(cloudflare);
    expect(isFine).toBe(false);
    expect(text).toContain("exactly one policy called “Atrium: platform”");
  });

  it("makes only what the platform offers", async () => {
    const platform = git["platform.yaml"] as { places: { cloudflare: { offers: object } } };
    const { cloudflare: place } = platform.places;
    const offers = { "web-app": 0, database: 0 };
    const cloudflare = new ExampleCloudflare(running);
    const { text } = await applied(cloudflare, {
      ...withFile("platform.yaml", {
        places: { ...platform.places, cloudflare: { ...place, offers } } as Document,
      }),
      "projects/shop/resources/shop-queue.yaml": { type: "queue", runs: "cloudflare" },
    });
    expect(text).toContain(
      "Stopped: Cloudflare cannot run shop-queue: platform.yaml offers no queue",
    );
    expect(cloudflare.queues).toEqual([]);
  });
});

describe("what stays open is closed, or said", () => {
  const closed = withFile(address, { openTo: "nobody" });
  const route = { pattern: "shop.example.com/*", script: "storefront" };
  const [workerApp, addressApp] = running.apps as [App, App];

  it.each<[string, Record<string, Document | undefined>]>([
    ["the platform keeps it now", { ...withFile("platform.yaml", { reserved: ["example.com"] }) }],
    ["its component is gone", { [storefront]: undefined }],
    [
      "another project has a file for it",
      {
        "projects/blog/project.yaml": { ...git[project] },
        "projects/blog/endpoints/shop.example.com.yaml": { to: "blog", openTo: "internet" },
      },
    ],
  ])("closes an address when %s", async (_, changes) => {
    const cloudflare = new ExampleCloudflare(running);
    await applied(cloudflare, { ...changes, ...closed });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("narrows an address that the platform keeps now, and never opens it", async () => {
    const kept = withFile("platform.yaml", { reserved: ["shop.example.com"] });
    const cloudflare = new ExampleCloudflare(running);
    await applied(cloudflare, { ...kept, ...withFile(address, { openTo: "platform" }) });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: platform"]);
    await applied(cloudflare, kept);
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: platform"]);
  });

  it.each<[string, Record<string, Document | undefined>]>([
    ["was retired", withFile(project, { retired })],
    ["became private", withFile(project, { privacy: "private" })],
  ])("closes what a project had open when it %s and its component is gone", async (_, changes) => {
    const cloudflare = new ExampleCloudflare(running);
    await applied(cloudflare, { ...changes, [storefront]: undefined });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it.each<[string, string, Record<string, Document>]>([
    [
      "GET /r2/buckets",
      "Cloudflare does not show its buckets",
      {
        "projects/blog/resources/blog-files.yaml": { type: "file-storage", runs: "cloudflare" },
      },
    ],
    [
      "GET /zones/1/dns_records",
      "Cloudflare does not show the DNS records of blog.example.com",
      {
        "projects/blog/components/blog.yaml": { ...git[storefront], uses: [] },
        "projects/blog/endpoints/blog.example.com.yaml": { to: "blog", openTo: "internet" },
      },
    ],
  ])("closes in the other projects when it may not ask %s", async (refuses, why, files) => {
    const cloudflare = new ExampleCloudflare({ ...running, refuses });
    const { isFine, text } = await applied(cloudflare, {
      ...closed,
      ...files,
      "projects/blog/project.yaml": { ...git[project] },
    });
    expect(isFine).toBe(false);
    expect(text).toContain(`Stopped: ${why}`);
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("closes the sign-in of a retired component that only a route leads to", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, domains: [], routes: [route] });
    await applied(cloudflare, { ...withFile(storefront, { retired }), [address]: undefined });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("says when a sign-in with the tag keeps a retired component open", async () => {
    const tagged = { ...addressApp, domain: "storefront.me.workers.dev" };
    const cloudflare = new ExampleCloudflare({ ...running, apps: [workerApp, tagged] });
    const { isFine, text } = await applied(cloudflare, withFile(storefront, { retired }));
    expect(isFine).toBe(false);
    expect(text).toContain("the sign-in “two” still lets people in");
  });

  it("says when a sign-in for one path keeps a closed address open", async () => {
    const byHand = { ...addressApp, name: "By hand", domain: "shop.example.com/admin" };
    const cloudflare = new ExampleCloudflare({
      ...running,
      domains: [],
      routes: [route],
      apps: [workerApp, addressApp, byHand],
    });
    const { isFine, text } = await applied(cloudflare, closed);
    expect(isFine).toBe(false);
    expect(text).toContain("shop.example.com/* still leads to the Worker storefront");
  });

  it("closes the Worker of a retired component that ran somewhere else since", async () => {
    const cloudflare = new ExampleCloudflare(running);
    const files = withFile(storefront, { type: "service", runs: "home", retired });
    expect(await applied(cloudflare, files)).toMatchObject({ isFine: true });
    expect(cloudflare.whoReaches("storefront")).toEqual(["nobody"]);
  });

  it("does not mind what leads to the address of a component at home", async () => {
    const cloudflare = new ExampleCloudflare({
      workers: [{ name: "other" }],
      routes: [{ pattern: "*.example.com/*", script: "other" }],
    });
    const files = withFile(storefront, { type: "service", runs: "home" });
    expect(await applied(cloudflare, files)).toMatchObject({ isFine: true });
  });

  it("is done with a retired component in one run", async () => {
    const byHand = { ...addressApp, name: "By hand" };
    delete byHand.project;
    const cloudflare = new ExampleCloudflare({ ...running, apps: [workerApp, byHand] });
    const files = withFile(storefront, { retired });
    expect(await applied(cloudflare, files)).toMatchObject({ isFine: true });
    expect((await applied(cloudflare, files)).text).not.toContain("Change:");
  });

  it("leaves no sign-in behind that it could not mark", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, apps: [], refuses: "PUT /tags" });
    expect(await applied(cloudflare)).toMatchObject({ isFine: false });
    expect(cloudflare.apps).toEqual([]);
    cloudflare.refuses = undefined;
    expect(await applied(cloudflare)).toMatchObject({ isFine: true });
  });

  it("opens its own address again under one of another project", async () => {
    const login = "projects/blog/endpoints/login.shop.example.com.yaml";
    const files = (openTo: string) => ({
      "projects/blog/project.yaml": { ...git[project] },
      "projects/blog/components/blog.yaml": { ...git[storefront], uses: [] },
      [login]: { to: "blog", openTo },
    });
    const cloudflare = new ExampleCloudflare({
      ...running,
      workers: [
        { name: "storefront", project: "shop" },
        { name: "blog", project: "blog" },
      ],
      domains: [
        { address: "shop.example.com", worker: "storefront" },
        { address: "login.shop.example.com", worker: "blog" },
      ],
    });
    expect(await applied(cloudflare, files("internet"))).toMatchObject({ isFine: true });
    expect(await applied(cloudflare, files("nobody"))).toMatchObject({ isFine: true });
    expect(await applied(cloudflare, files("internet"))).toMatchObject({ isFine: true });
    expect(cloudflare.whoOpens("login.shop.example.com")).toEqual(["Atrium: internet"]);
  });

  it("does not open an address that a route leads to another component", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      workers: [
        { name: "storefront", project: "shop" },
        { name: "admin", project: "shop" },
      ],
      domains: [],
      routes: [{ ...route, script: "admin" }],
      apps: [workerApp],
    });
    const { isFine } = await applied(cloudflare);
    expect(isFine).toBe(false);
    expect(cloudflare.whoOpens("shop.example.com")).not.toEqual(["Atrium: internet"]);
  });
});

describe("a file with a mistake still closes", () => {
  const [workerApp, addressApp] = running.apps as [App, App];
  const art = "projects/art/project.yaml";
  const artist = "projects/art/components/storefront.yaml";

  it.each<[string, Record<string, Document | undefined>]>([
    ["a retired project", withFile(project, { retired, owner: 5 })],
    ["a retired component", withFile(storefront, { retired, type: "web" })],
    ["a retired component on a place that is gone", withFile(storefront, { retired, runs: "x" })],
    [
      "a retired component whose name another project took",
      {
        [art]: { ...git[project] },
        [artist]: { ...git[storefront] },
        ...withFile(storefront, { retired }),
      },
    ],
  ])("closes %s", async (_, changes) => {
    const cloudflare = new ExampleCloudflare(running);
    expect(await applied(cloudflare, changes)).toMatchObject({ isFine: false });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["nobody"]);
  });

  it("closes the address of a project that became private", async () => {
    const cloudflare = new ExampleCloudflare(running);
    await applied(cloudflare, withFile(project, { privacy: "private", owner: 5 }));
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it.each<[string, Document]>([
    ["runs somewhere else", { type: "service", runs: "home" }],
    ["is retired", { retired }],
  ])("keeps an address when a component of another project %s", async (_, more) => {
    const cloudflare = new ExampleCloudflare(running);
    await applied(cloudflare, {
      [art]: { ...git[project] },
      [artist]: { ...git[storefront], ...more },
    });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: internet"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["Atrium: platform"]);
  });

  it.each(["internet", "sign-in", "platform"])(
    "opens nothing to more people than a policy made by hand, for %s",
    async (openTo) => {
      const cloudflare = new ExampleCloudflare({
        ...running,
        policies: [...usualPolicies, { name: "Team", decision: "allow" }],
        apps: [workerApp, { ...addressApp, rules: ["Team"] }],
      });
      await applied(cloudflare, {
        ...withFile(address, { openTo }),
        ...withFile(database, { type: "x" }),
      });
      expect(["Team", "nobody"]).toContain(cloudflare.whoOpens("shop.example.com")[0]);
    },
  );

  it("narrows an address behind a wide sign-in made by hand", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      databases: [{ name: "shop-db" }],
      apps: [{ name: "By hand", worker: "storefront", rules: ["Atrium: internet"] }],
    });
    await applied(cloudflare, withFile(address, { openTo: "platform" }));
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: platform"]);
  });

  it("says when Git closes an address of a component at home that a route still serves", async () => {
    const cloudflare = new ExampleCloudflare({
      workers: [{ name: "other" }],
      routes: [{ pattern: "shop.example.com/*", script: "other" }],
    });
    const { isFine } = await applied(cloudflare, {
      ...withFile(storefront, { type: "service", runs: "home" }),
      ...withFile(address, { openTo: "nobody" }),
    });
    expect(isFine).toBe(false);
  });
});

describe("a retired project", () => {
  it.each<[string, Record<string, Document | undefined>]>([
    ["is all that is left", { [storefront]: undefined, [address]: undefined }],
    ["still has its address", { [storefront]: undefined }],
  ])("closes its Worker and addresses when its file %s", async (_, changes) => {
    const cloudflare = new ExampleCloudflare(running);
    await applied(cloudflare, { ...changes, ...withFile(project, { retired }) });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
    expect(cloudflare.whoReaches("storefront")).toEqual(["nobody"]);
  });

  it.each([project, storefront])("is not meant by an empty mark in %s", async (path) => {
    const cloudflare = new ExampleCloudflare(running);
    const files = withFile(path, { retired: null });
    expect(await applied(cloudflare, files)).toMatchObject({ isFine: true });
    expect(cloudflare.changes).toEqual([]);
  });
});

describe("a project with the name of a deleted one", () => {
  const before = "2026-01-02T10:00:00.000Z";
  const now = "2026-12-01T10:00:00.000Z";
  const again = withFile(project, { started: now });
  const ofBefore = (start: Start): Start => ({
    workers: (start.workers ?? []).map((one) => ({ ...one, started: before })),
    databases: (start.databases ?? []).map((one) => ({ ...one, started: before })),
    domains: start.domains ?? [],
    apps: (start.apps ?? []).map((one) => ({ ...one, started: before })),
  });

  it.each<[string, Start]>([
    ["marked with when it started", ofBefore(running)],
    ["marked with its name only", running],
  ])("gets nothing of the old one, which was %s", async (_, start) => {
    const cloudflare = new ExampleCloudflare(start);
    const { isFine, text } = await applied(cloudflare, again);
    expect(isFine).toBe(false);
    for (const what of ["The database shop-db", "The Worker storefront", "The sign-in two"]) {
      expect(text).toContain(`Stopped: ${what} belongs to an earlier project called shop`);
    }
    expect(text).toContain(`atrium-started with the value ${now}`);
    expect(cloudflare.changes).toEqual([]);
  });

  it("does not give a project without a start what a later one made", async () => {
    const cloudflare = new ExampleCloudflare(ofBefore(running));
    const { text } = await applied(cloudflare);
    expect(text).toContain("The database shop-db belongs to an earlier project called shop");
    expect(text).toContain("without the tag atrium-started");
    expect(cloudflare.changes).toEqual([]);
  });

  it("knows what it made itself", async () => {
    const cloudflare = new ExampleCloudflare();
    await applied(cloudflare, again);
    expect(cloudflare.startedOf("shop-db")).toBe(now);
    cloudflare.deploy("storefront");
    expect(await applied(cloudflare, again)).toMatchObject({ isFine: true });
    expect((await applied(cloudflare, again)).text).toContain("Nothing to change");
  });

  it("leaves the old one alone, also when the file of the new one has a mistake", async () => {
    const cloudflare = new ExampleCloudflare(ofBefore(running));
    const wrong = { started: now, privacy: "everybody", retired: { on: "2026-12-02" } };
    expect(await applied(cloudflare, withFile(project, wrong))).toMatchObject({ isFine: false });
    expect(cloudflare.changes).toEqual([]);
  });

  it("marks a new sign-in like its Worker while the start cannot be read", async () => {
    const cloudflare = new ExampleCloudflare({
      workers: [
        { name: "api", project: "shop", started: before },
        { name: "storefront", project: "shop", started: now },
      ],
      domains: [{ address: "old.example.com", worker: "storefront" }],
    });
    const wrong = {
      ...withFile(project, { started: "x" }),
      ...withFile(storefront, { retired: { on: "2026-12-02" }, uses: [] }),
      [address]: undefined,
    };
    await applied(cloudflare, wrong);
    expect(cloudflare.startedOf("Atrium: storefront")).toBe(now);
  });

  it("marks the new sign-in of an address like the Worker behind it", async () => {
    const cloudflare = new ExampleCloudflare({
      ...running,
      workers: [{ name: "storefront", project: "shop", started: now }],
      apps: [],
    });
    await applied(cloudflare, {
      ...withFile(project, { started: "x" }),
      ...withFile(address, { openTo: "sign-in" }),
    });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["Atrium: sign-in"]);
    expect(cloudflare.startedOf("Atrium: shop.example.com")).toBe(now);
  });

  it("names the sign-in of a Worker that was not handed over with it", async () => {
    const { workers = [], databases = [], ...rest } = running;
    const cloudflare = new ExampleCloudflare({
      ...rest,
      workers: workers.map((one) => ({ ...one, started: now })),
      databases: databases.map((one) => ({ ...one, started: now })),
      apps: (running.apps ?? []).map((one) =>
        one.worker === undefined ? { ...one, started: now } : one,
      ),
    });
    const { isFine, text } = await applied(cloudflare, again);
    expect(isFine).toBe(false);
    expect(text).toMatch(/The sign-in \S+ belongs to an earlier project called shop/);
  });

  it("still closes when the file that says when it started has a mistake", async () => {
    const cloudflare = new ExampleCloudflare(ofBefore(running));
    await applied(cloudflare, {
      ...withFile(project, { started: "x" }),
      ...withFile(address, { openTo: "nobody" }),
    });
    expect(cloudflare.whoOpens("shop.example.com")).toEqual(["nobody"]);
  });

  it("names what is left of the old one", async () => {
    const files = {
      ...again,
      [database]: undefined,
      [storefront]: { ...git[storefront], uses: [] },
    };
    const { text } = await applied(new ExampleCloudflare(ofBefore(running)), files);
    expect(text).toContain("Left alone: shop-db is of an earlier project called shop");
  });
});

describe("the language that the platform promises", () => {
  const speaking = (type: string, speaks: string) => {
    const platform = git["platform.yaml"] as {
      places: { cloudflare: { offers: Document } };
    };
    const { cloudflare: place } = platform.places;
    const offers = { ...place.offers, [type]: { cost: 0, speaks } };
    const places = { ...platform.places, cloudflare: { ...place, offers } };
    return withFile("platform.yaml", { places: places as Document });
  };

  it("stops a database that would speak another one", async () => {
    const cloudflare = new ExampleCloudflare({ ...running, databases: [] });
    const { isFine, text } = await applied(cloudflare, speaking("database", "PostgreSQL"));
    expect(isFine).toBe(false);
    expect(text).toContain("promises a database that speaks PostgreSQL");
    expect(cloudflare.databases).toEqual([]);
  });

  it.each([
    ["database", "sqlite"],
    ["file-storage", "S3"],
  ])("makes a %s that speaks %s", async (type, speaks) => {
    const cloudflare = new ExampleCloudflare({ ...running, databases: [] });
    const more = { "projects/shop/resources/shop-more.yaml": { type, runs: "cloudflare" } };
    expect(await applied(cloudflare, { ...speaking(type, speaks), ...more })).toMatchObject({
      isFine: true,
    });
    expect(cloudflare.projectOf("shop-more")).toBe("shop");
  });

  it("does not hold up a project whose database is there", async () => {
    const files = speaking("database", "PostgreSQL");
    expect(await applied(new ExampleCloudflare(running), files)).toMatchObject({ isFine: true });
  });
});

describe("the log of GitHub Actions", () => {
  it("takes no order from a file", async () => {
    const files = withFile(storefront, { runs: "##[add-mask]Stopped\n::error::x" });
    const { text } = await applied(new ExampleCloudflare(running), files);
    expect(text).toContain("add-mask");
    expect(text).not.toMatch(/##\[|^\s*::/m);
  });
});
