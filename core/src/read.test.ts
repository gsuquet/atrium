import { expect, it } from "vitest";
import type { Document } from "./documents.ts";
import { documents, shop } from "./example.test-support.ts";
import { change, tools } from "./example-tools.test-support.ts";
import { specIn } from "./files.ts";
import { isObstacle, type Obstacle } from "./path.ts";
import type { Versions } from "./ports.ts";
import { me, platform, projects } from "./read.ts";

type Changes = Parameters<typeof documents>[0];

const repository = "code.example.com/lea/storefront";
const version = (id: string) => ({ id, name: `version ${id}`, note: `What ${id} brings` });
const good = { works: true, checks: "passed", fits: true } as const;
const belongsTo = { projects: ["shop"], file: "names.yaml" };
const versions: Versions = {
  belongsTo,
  live: version("c3"),
  previews: [
    { ...version("c4"), ...good, address: "c4.example.com" },
    { ...version("c5"), ...good, checks: "running" },
    { ...version("c6"), ...good, fits: false },
  ],
  older: [version("c2")],
};

function example(changes: Changes = {}, answer = async () => new Map([[repository, versions]])) {
  const { adapters } = tools({ documents: documents(changes) });
  return { ...adapters, code: { ...adapters.code, versions: answer } };
}

const as = (name: string) => ({ who: { name, agent: false }, now: "2026-12-29T12:00:00Z" });

function answer<T extends object>(found: T | Obstacle): T {
  if (isObstacle(found)) throw new Error(found.title);
  return found;
}

const projectsOf = async (name: string, ...given: Parameters<typeof example>) =>
  answer(await projects(example(...given), as(name)));

const shopFor = async (name: string, ...given: Parameters<typeof example>) => {
  const found = (await projectsOf(name, ...given)).projects.find((one) => one.name === "shop");
  if (!found) throw new Error("No shop");
  return found;
};

const partOf = <T extends { name: string }>(parts: T[], name: string) =>
  parts.find((part) => part.name === name);

it("shows only the projects a person may look at, and what they may do there", async () => {
  const seen = async (name: string) =>
    (await projectsOf(name)).projects.map((project) => [project.name, project.may]);
  expect(await seen("lea")).toEqual([["shop", "own"]]);
  expect(await seen("kim")).toEqual([["shop", "look"]]);
  expect(await seen("sam")).toEqual([
    ["atrium", "own"],
    ["blog", "own"],
    ["shop", "change"],
  ]);
});

it("shows what a project holds", async () => {
  expect(await shopFor("lea")).toMatchObject({
    owner: "lea",
    members: [
      { name: "kim", may: "look" },
      { name: "sam", may: "change" },
    ],
    privacy: "public",
    runs: { id: "cloud", name: "Cloudflare", home: false },
    components: [
      { name: "orders", typeName: "Service", uses: ["shop-db"] },
      { name: "storefront", typeName: "Web app", path: `${shop}/components/storefront.yaml` },
    ],
    resources: [
      { name: "shop-db", typeName: "Database", gigabytes: 5, backups: true, usedBy: ["orders"] },
    ],
    endpoints: [{ address: "shop.example.com", to: "storefront", openTo: "internet" }],
  });
});

it("says for each preview whether it is ready, still checked or stopped, and why", async () => {
  const { components } = await shopFor("kim");
  expect(partOf(components, "storefront")?.versions).toEqual({
    mayMove: false,
    live: version("c3"),
    previews: [
      { ...version("c4"), state: "ready", address: "c4.example.com" },
      { ...version("c5"), state: "checking", why: expect.stringContaining("still running") },
      { ...version("c6"), state: "stopped", why: expect.stringContaining("does not fit") },
    ],
    older: [version("c2")],
  });
});

it("shows nothing of a repository that does not name the project, and says what to do", async () => {
  const seenWith = async (found: Map<string, Versions>) =>
    partOf((await shopFor("lea", {}, async () => found)).components, "storefront")?.versions;
  const strange = { ...versions, belongsTo: { ...belongsTo, projects: ["blog"] } };
  expect(await seenWith(new Map([[repository, strange]]))).toEqual({
    mayMove: false,
    why: "The repository of storefront does not name shop as its project. Add shop to names.yaml there first.",
    previews: [],
    older: [],
  });
  const loose = { ...versions, isUnguarded: true };
  expect(await seenWith(new Map([[repository, loose]]))).toMatchObject({
    mayMove: false,
    why: "The repository of storefront does not hold every change to a check on an up-to-date branch. Ask the people who run the platform to set that.",
  });
  const lost = { ...versions, isUnread: true };
  expect(await seenWith(new Map([[repository, lost]]))).toBe("unknown");
  expect(await seenWith(new Map())).toEqual({
    mayMove: false,
    why: "Atrium has no access to the repository of storefront. Ask the people who run the platform if it can have it.",
    previews: [],
    older: [],
  });
});

it("still shows the projects when the versions cannot be read", async () => {
  const { components } = await shopFor("lea", {}, async () => {
    throw new Error("no answer");
  });
  expect(partOf(components, "storefront")?.versions).toBe("unknown");
});

it("shows no versions of a repository that a project they cannot see uses too", async () => {
  const hidden = {
    "projects/atrium/components/atrium.yaml": {
      type: "web-app",
      repository,
      runs: "cloud",
      uses: [],
    },
  };
  const versionsFor = async (name: string) =>
    partOf((await shopFor(name, hidden)).components, "storefront")?.versions;
  expect(await versionsFor("lea")).toBeUndefined();
  expect(await versionsFor("sam")).toMatchObject({ live: version("c3") });
});

it("shows no versions where nothing has a preview", async () => {
  const { components } = await shopFor("lea", {
    [`${shop}/components/storefront.yaml`]: {
      type: "web-app",
      repository,
      runs: "paid",
      uses: [],
    },
  });
  expect(partOf(components, "storefront")).not.toHaveProperty("versions");
});

const retired = { since: "2026-12-20", until: "2027-01-19", by: "lea" };
const paid = { type: "database", gigabytes: 5, runs: "paid" };

it("counts what runs, and storage until its data is deleted", async () => {
  const path = `${shop}/resources/shop-db.yaml`;
  const file = `${shop}/components/storefront.yaml`;
  const site = { type: "web-app", repository, runs: "paid", uses: [] };
  const gone = { ...retired, until: "2026-12-28" };
  const project = { owner: "lea", members: {}, privacy: "public", runs: "cloud", retired };
  const counted = async (changes: Changes) => {
    const { cost, components, resources } = await shopFor("lea", changes);
    const names = [...components, ...resources].filter(({ counts }) => counts);
    return { cost, names: names.map(({ name }) => name) };
  };
  const web = { ...site, retired };
  expect(await counted({ [path]: paid, [file]: site })).toEqual({
    cost: 12,
    names: ["orders", "storefront", "shop-db"],
  });
  expect(await counted({ [path]: { ...paid, retired }, [file]: web })).toEqual({
    cost: 9,
    names: ["orders", "shop-db"],
  });
  expect(await counted({ [path]: { ...paid, retired: gone }, [file]: web })).toEqual({
    cost: 0,
    names: ["orders"],
  });
  expect(await counted({ [path]: paid, [file]: site, [`${shop}/project.yaml`]: project })).toEqual({
    cost: 9,
    names: ["shop-db"],
  });
});

it("tells what counts in the limit from what still runs after a retirement that failed", async () => {
  const path = `${shop}/resources/shop-db.yaml`;
  const failed = change(
    { state: "merged", at: "2026-12-20T10:00:00Z", revision: "r2" },
    { things: ["shop-db"] },
  );
  const { adapters } = tools({
    documents: documents({ [path]: { ...paid, retired: { ...retired, until: "2026-12-28" } } }),
    changes: [failed],
    progress: {
      [failed.id]: { state: "failed", while: "starting", error: "Refused", stillRuns: true },
    },
  });
  const { projects: all } = answer(await projects(adapters, as("lea")));
  const found = all.find(({ name }) => name === "shop")?.resources;
  expect(found).toMatchObject([{ name: "shop-db", counts: true, countsInLimit: false }]);
});

it("says until when what is retired can come back", async () => {
  const seen = async (until: string) =>
    (
      await shopFor("lea", {
        [`${shop}/resources/shop-db.yaml`]: { ...paid, retired: { ...retired, until } },
      })
    ).resources[0]?.retired;
  expect(await seen("2026-12-29")).toMatchObject({ until: "2026-12-29", comesBack: true });
  expect(await seen("2026-12-28")).toMatchObject({ comesBack: false });
});

it("names the files with a mistake to who can change them, and to nobody else", async () => {
  const broken = { [`${shop}/components/orders.yaml`]: { type: "shop" } };
  const faultsFor = async (name: string) => (await projectsOf(name, broken)).faults;
  const fault = { path: `${shop}/components/orders.yaml`, project: "shop" };
  expect(await faultsFor("lea")).toEqual([{ ...fault, text: expect.any(String) }]);
  expect(await faultsFor("kim")).toEqual([]);
});

it("tells who may only look that a project is partly read, without the file", async () => {
  const broken = { [`${shop}/components/orders.yaml`]: { type: "shop" } };
  for (const name of ["lea", "sam", "kim"]) {
    expect(await shopFor(name)).toMatchObject({ partlyRead: false });
    expect(await shopFor(name, broken)).toMatchObject({ partlyRead: true });
  }
});

it("tells who may move a version of a component", async () => {
  const mayMove = async (name: string, changes: Changes = {}) => {
    const versionsFound = partOf((await shopFor(name, changes)).components, "storefront")?.versions;
    return typeof versionsFound === "object" && versionsFound.mayMove;
  };
  expect(await mayMove("lea")).toBe(true);
  expect(await mayMove("sam")).toBe(true);
  expect(await mayMove("kim")).toBe(false);
  expect(await mayMove("sam", { [`${shop}/components/orders.yaml`]: {} })).toBe(false);
});

it("tells which components can have an endpoint", async () => {
  const { components } = await shopFor("lea", {
    [`${shop}/components/mailer.yaml`]: {
      type: "background-job",
      image: "a.example/b:1",
      runs: "paid",
    },
  });
  expect(components.map(({ name, canHaveEndpoint }) => [name, canHaveEndpoint])).toEqual([
    ["mailer", false],
    ["orders", true],
    ["storefront", true],
  ]);
});

it("gives who runs the platform every fault, also of a project that nobody owns", async () => {
  const seen = answer(
    await platform(
      example({ "projects/lost/project.yaml": { privacy: "public" }, "people/noa.yaml": "none" }),
      as("sam"),
    ),
  );
  expect(seen.faults).toEqual([
    { path: "people/noa.yaml", text: expect.any(String) },
    { path: "projects/lost/project.yaml", project: "lost", text: expect.any(String) },
  ]);
});

it("tells people about themselves", async () => {
  const about = async (name: string, changes?: Changes) =>
    answer(await me(example(changes), as(name)));
  expect(await about("lea", { [`${shop}/resources/shop-db.yaml`]: paid })).toEqual({
    name: "lea",
    runsPlatform: false,
    groups: [],
    limits: { projects: 5, cost: 25 },
    projects: 1,
    cost: 9,
  });
  expect(await about("sam")).toEqual({
    name: "sam",
    runsPlatform: true,
    groups: [],
    projects: 2,
    cost: 0,
  });
  const broken = { [`${shop}/components/orders.yaml`]: {} };
  expect(await about("lea", broken)).not.toHaveProperty("cost");
});

it("shows the platform only to who runs it", async () => {
  expect(await platform(example(), as("lea"))).toMatchObject({
    title: "You do not run the platform",
  });
  const seen = answer(await platform(example(), as("sam")));
  expect(seen).toMatchObject({
    domains: ["example.com"],
    limits: { projects: 5, cost: 25 },
    retiredDays: 30,
    people: [
      { name: "kim", limits: { projects: 1, cost: 10 } },
      { name: "lea", limits: { projects: 5, cost: 25 } },
      { name: "sam", runsPlatform: true },
    ],
  });
  expect(seen.places.map(({ id, components, resources }) => [id, components, resources])).toEqual([
    ["home", 0, 0],
    ["cloud", 3, 1],
    ["paid", 0, 0],
  ]);
  expect(partOf(seen.places, "Google Cloud")?.offers).toContainEqual({
    type: "database",
    name: "Database",
    cost: 9,
    backups: false,
  });
});

it("never tells a project which provider holds its storage", async () => {
  const { resources } = await shopFor("sam");
  expect(resources).toHaveLength(1);
  expect(resources[0]).not.toHaveProperty("runs");
  expect(JSON.stringify(resources)).not.toMatch(/cloud/i);
});

it("tells who runs the platform where everything is kept, also in projects of others", async () => {
  const hidden = {
    "projects/diary/project.yaml": { owner: "kim", members: {}, privacy: "private", runs: "cloud" },
    "projects/diary/resources/diary-files.yaml": {
      type: "file-storage",
      gigabytes: 1,
      runs: "paid",
    },
    "platform.yaml": {
      ...specIn(documents().get("platform.yaml")),
      resources: { "file-storage": "paid" },
    },
    [`${shop}/resources/shop-db.yaml`]: {
      type: "database",
      runs: "cloud",
      retired: { since: "2026-12-01", until: "2026-12-31", by: "lea" },
    },
  };
  const { storage, resources } = answer(await platform(example(hidden), as("sam")));
  expect(resources).toEqual([
    {
      name: "diary-files",
      project: "diary",
      type: "file-storage",
      typeName: "File storage",
      gigabytes: 1,
      cost: 9,
      runs: { id: "paid", name: "Google Cloud", home: false },
    },
    {
      name: "shop-db",
      project: "shop",
      type: "database",
      typeName: "Database",
      cost: 0,
      runs: { id: "cloud", name: "Cloudflare", home: false },
      retired: true,
    },
  ]);
  expect(storage).toEqual([
    { type: "database", name: "Database" },
    {
      type: "file-storage",
      name: "File storage",
      place: { id: "paid", name: "Google Cloud", home: false },
    },
    { type: "queue", name: "Queue" },
    { type: "cache", name: "Cache" },
    { type: "event-stream", name: "Event stream" },
    { type: "analytics", name: "Analytics" },
    { type: "git-storage", name: "Git storage" },
  ]);
});

it("still shows the platform, and what is kept, when the file of a project has a mistake", async () => {
  const broken = { [`${shop}/project.yaml`]: { owner: "lea", runs: "cloud" } };
  const { resources, faults } = answer(await platform(example(broken), as("sam")));
  expect(resources).toMatchObject([{ name: "shop-db", project: "shop" }]);
  expect(faults).toMatchObject([{ path: `${shop}/project.yaml` }]);
});

it("says what a project's code needs, from the platform", async () => {
  const base = specIn(documents().get("platform.yaml"));
  const places = base.places as Record<string, { offers: Document }>;
  const offers = {
    ...places.cloud?.offers,
    database: { cost: 0, speaks: "SQLite", backups: false },
  };
  const changes = {
    "platform.yaml": { ...base, places: { cloud: { ...places.cloud, offers } } },
  };
  expect((await shopFor("lea", changes)).resources).toMatchObject([
    { name: "shop-db", speaks: "SQLite", backups: false },
  ]);
});

it("says why nothing can be read", async () => {
  const changes = [{}, { "platform.yaml": "none" }];
  for (const read of [me, projects, platform]) {
    for (const change of changes) {
      const found = await read(example(change), as("nobody"));
      expect(found).toMatchObject({ title: "nobody has no access yet" });
      expect(found).not.toHaveProperty("detail");
    }
    expect(await read(example({ "platform.yaml": "none" }), as("lea"))).toMatchObject({
      title: "platform.yaml has a mistake",
    });
  }
});
