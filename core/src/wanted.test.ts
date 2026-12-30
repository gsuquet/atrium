import { expect, it } from "vitest";
import type { Json } from "./documents.ts";
import { documents, shop } from "./example.test-support.ts";
import { wantedOn } from "./wanted.ts";

const today = "2026-12-29";
const on = (changes: Record<string, Json | undefined> = {}, place = "cloud") =>
  wantedOn(documents(changes), place, today);
const retired = { since: "2026-12-01", until: "2026-12-31", by: "lea" };
const project = { owner: "lea", members: {}, privacy: "public", runs: "cloud" };
const storefront = {
  type: "web-app",
  repository: "code.example.com/lea/storefront",
  runs: "cloud",
};
const database = { type: "database", gigabytes: 5, runs: "cloud" };
const address = `${shop}/endpoints/shop.example.com.yaml`;

it("says what Git wants on one place", () => {
  const { components, resources, endpoints, faults } = on();
  expect(faults).toEqual([]);
  expect(components.map(({ name, project }) => `${project}/${name}`)).toEqual([
    "atrium/atrium",
    "shop/orders",
    "shop/storefront",
  ]);
  expect(resources).toEqual([{ name: "shop-db", project: "shop", type: "database" }]);
  expect(endpoints).toEqual([
    { address: "shop.example.com", project: "shop", to: "storefront", openTo: "internet" },
  ]);
});

it("leaves out what runs somewhere else, with its addresses", () => {
  const { components, resources, endpoints } = on({
    [`${shop}/components/storefront.yaml`]: { ...storefront, runs: "home" },
    [`${shop}/resources/shop-db.yaml`]: { ...database, runs: "home" },
  });
  expect(components.map(({ name }) => name)).toEqual(["atrium", "orders"]);
  expect(resources).toEqual([]);
  expect(endpoints).toMatchObject([{ openTo: "nobody", elsewhere: true }]);
});

it("closes the addresses of what is retired, and says how long it is kept", () => {
  const { components, endpoints } = on({
    [`${shop}/components/storefront.yaml`]: { ...storefront, retired },
  });
  expect(components.at(-1)).toMatchObject({ name: "storefront", retired: { until: "2026-12-31" } });
  expect(endpoints).toMatchObject([{ address: "shop.example.com", openTo: "nobody" }]);
});

it("retires everything in a retired project, and keeps the day of what was retired before", () => {
  const { components, resources, endpoints } = on({
    [`${shop}/project.yaml`]: { ...project, retired },
    [`${shop}/resources/shop-db.yaml`]: {
      ...database,
      retired: { ...retired, until: "2026-12-20" },
    },
  });
  expect(components.filter((one) => one.project === "shop")).toMatchObject([
    { name: "orders", retired: { until: "2026-12-31", over: false } },
    { name: "storefront", retired: { until: "2026-12-31", over: false } },
  ]);
  expect(resources).toMatchObject([
    { name: "shop-db", retired: { until: "2026-12-20", over: true } },
  ]);
  expect(endpoints).toMatchObject([{ openTo: "nobody" }]);
});

it("says what it can read of a project with a mistake, next to the mistake", () => {
  const path = `${shop}/components/orders.yaml`;
  const { components, resources, endpoints, faults } = on({ [path]: { type: "web" } });
  expect(faults).toMatchObject([{ path, project: "shop" }]);
  expect(components.map(({ name }) => name)).toEqual(["atrium", "storefront"]);
  expect(resources).toMatchObject([{ name: "shop-db" }]);
  expect(endpoints).toMatchObject([{ address: "shop.example.com", openTo: "internet" }]);
});

it("still closes and retires in a project with a mistake", () => {
  const { components, endpoints } = on({
    [`${shop}/resources/shop-db.yaml`]: { type: "databases" },
    [`${shop}/components/orders.yaml`]: {
      type: "service",
      image: "a.example/b:1",
      runs: "cloud",
      retired,
    },
    [address]: { to: "storefront", openTo: "nobody" },
  });
  expect(components).toContainEqual(
    expect.objectContaining({
      name: "orders",
      retired: {
        until: "2026-12-31",
        over: false,
      },
    }),
  );
  expect(endpoints).toMatchObject([{ address: "shop.example.com", openTo: "nobody" }]);
});

it("closes an address wherever its component runs", () => {
  const { endpoints } = on({
    [`${shop}/components/storefront.yaml`]: { ...storefront, runs: "home" },
    [address]: { to: "storefront", openTo: "nobody" },
  });
  expect(endpoints).toMatchObject([{ address: "shop.example.com", openTo: "nobody" }]);
});

it("keeps what is retired until the end of its last day", () => {
  const { resources } = on({
    [`${shop}/resources/shop-db.yaml`]: { ...database, retired: { ...retired, until: today } },
  });
  expect(resources).toMatchObject([{ retired: { until: today, over: false } }]);
});

it("does not let a project that stays at home run somewhere else", () => {
  const path = `${shop}/project.yaml`;
  const { faults } = on({
    [path]: { ...project, privacy: "home" },
    [address]: { to: "storefront", openTo: "nobody" },
  });
  expect(faults).toEqual([
    { path, project: "shop", text: "shop stays at home, so nothing of it can run on Cloudflare" },
  ]);
});

it("says nothing about a mistake that holds no project up", () => {
  expect(on({ "people/lea.yaml": { limits: "none" } }).faults).toEqual([]);
});

it("wants nothing at all when the platform cannot be read", () => {
  const { components, resources, endpoints, faults } = on({ "platform.yaml": undefined });
  expect([...components, ...resources, ...endpoints]).toEqual([]);
  expect(faults).toContainEqual({ path: "platform.yaml", text: "it is missing" });
});

it("wants nothing on a place that the platform does not have", () => {
  const { components, faults } = on({}, "moon");
  expect(components).toEqual([]);
  expect(faults).toEqual([
    { path: "platform.yaml", text: "spec.places has no moon, so nothing can run there" },
  ]);
});

it("closes an address that the privacy of its project does not allow", () => {
  const { endpoints, faults } = on({
    [`${shop}/project.yaml`]: { ...project, privacy: "private" },
  });
  expect(faults).toMatchObject([{ path: address, text: expect.stringContaining("not public") }]);
  expect(endpoints).toMatchObject([{ address: "shop.example.com", openTo: "nobody" }]);
});

it.each([
  [
    "an address outside the domains",
    { [`${shop}/endpoints/shop.example.org.yaml`]: { to: "storefront", openTo: "sign-in" } },
    `${shop}/endpoints/shop.example.org.yaml`,
    "example.com",
  ],
  [
    "something that does not answer",
    { [`${shop}/components/storefront.yaml`]: { ...storefront, type: "background-job" } },
    address,
    "storefront does not answer calls",
  ],
])("stops a project that opens %s", (_, changes, path, why) => {
  expect(on(changes).faults).toMatchObject([
    { path, project: "shop", text: expect.stringContaining(why) },
  ]);
});

it("does not check the address of what is closed", () => {
  const { endpoints, faults } = on({
    [`${shop}/project.yaml`]: { ...project, privacy: "private" },
    [address]: { to: "storefront", openTo: "nobody" },
  });
  expect(faults).toEqual([]);
  expect(endpoints).toMatchObject([{ openTo: "nobody" }]);
});

it("marks the addresses that the platform keeps for itself", () => {
  const changes = {
    "projects/atrium/endpoints/atrium.example.com.yaml": { to: "atrium", openTo: "sign-in" },
  };
  const platform = documents().get("platform.yaml") as { spec: Record<string, Json> };
  const { endpoints, faults } = on({
    ...changes,
    "platform.yaml": { ...platform.spec, reserved: ["atrium.example.com"] },
  });
  expect(faults).toEqual([]);
  expect(endpoints).toContainEqual({
    address: "atrium.example.com",
    project: "atrium",
    to: "atrium",
    openTo: "sign-in",
    kept: true,
  });
});

it("says when an address is under one of another project", () => {
  const path = "projects/atrium/endpoints/login.shop.example.com.yaml";
  const { endpoints } = on({ [path]: { to: "atrium", openTo: "sign-in" } });
  expect(endpoints.find(({ project }) => project === "atrium")?.under).toBe("shop.example.com");
  expect(endpoints.find(({ project }) => project === "shop")).not.toHaveProperty("under");
});

it("says what the place does not offer", () => {
  const { spec } = documents().get("platform.yaml") as { spec: Record<string, Json> };
  const home = { name: "At home", home: true, offers: { "web-app": 0 } };
  const changes = {
    "platform.yaml": { ...spec, places: { ...(spec.places as object), home } },
    [`${shop}/resources/shop-queue.yaml`]: { type: "queue", runs: "home" },
    [`${shop}/components/storefront.yaml`]: { ...storefront, runs: "home" },
  };
  const { resources, components } = on(changes, "home");
  expect(resources).toMatchObject([{ name: "shop-queue", notOffered: true }]);
  expect(components).toMatchObject([{ name: "storefront" }]);
  expect(components[0]).not.toHaveProperty("notOffered");
});

it("says what a resource speaks, and when its project started", () => {
  const { spec } = documents().get("platform.yaml") as { spec: Record<string, Json> };
  const offers = { "web-app": 0, service: 0, database: { cost: 0, speaks: "SQLite" } };
  const places = { cloud: { name: "Cloudflare", offers } };
  const { resources, started } = on({
    "platform.yaml": { ...spec, places },
    [`${shop}/project.yaml`]: { ...project, started: "2026-12-01T10:00:00Z" },
    "projects/art/project.yaml": { ...project, started: "yesterday" },
    "projects/blog/project.yaml": { ...project, owner: 5, started: "2026-12-02T10:00:00Z" },
  });
  expect(resources).toMatchObject([{ name: "shop-db", speaks: "SQLite" }]);
  expect(started.get("shop")).toBe("2026-12-01T10:00:00.000Z");
  expect(started.get("blog")).toBe("2026-12-02T10:00:00.000Z");
  expect([started.has("atrium"), started.get("atrium"), started.has("art")]).toEqual([
    true,
    undefined,
    false,
  ]);
});

it("finds no mistake in a retired project that stays at home", () => {
  const { faults } = on({ [`${shop}/project.yaml`]: { ...project, privacy: "home", retired } });
  expect(faults).toEqual([]);
});
