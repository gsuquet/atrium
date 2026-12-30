import { expect, it } from "vitest";
import { readDocuments } from "./description.ts";
import type { Document, Json } from "./documents.ts";
import { documents, shop, typesAt } from "./example.test-support.ts";
import { specIn } from "./files.ts";

const read = (changes: Record<string, Json | undefined>) => readDocuments(documents(changes));
const database = "types/resources/database.yaml";
const service = "types/components/service.yaml";
const specOf = (path: string) => specIn(documents().get(path));

const vault = {
  name: "Vault",
  hint: "For what nobody else may read.",
  order: 1,
  suffix: "vault",
  settings: { gigabytes: { sizes: [10, 2], usual: 2 } },
  places: {
    cloud: { cost: 4, largest: 5, speaks: "KV", backups: false, makes: "a-vault" },
    home: { cost: 0, speaks: "KV" },
  },
};

it("reads a type of storage from its file, with the places that keep it", () => {
  const { resourceTypes, faults } = read({ "types/resources/vault.yaml": vault });
  expect(faults).toEqual([]);
  expect(resourceTypes.get("vault")).toEqual({
    id: "vault",
    name: "Vault",
    hint: "For what nobody else may read.",
    order: 1,
    suffix: "vault",
    gigabytes: { sizes: [2, 10], usual: 2 },
    offers: new Map([
      ["home", { cost: 0, speaks: "KV", backups: false }],
      ["cloud", { cost: 4, largest: 5, speaks: "KV", backups: false }],
    ]),
  });
});

it("reads a type of component, and backs up what a place backs up", () => {
  const { componentTypes, resourceTypes } = read({
    "types/components/robot.yaml": { name: "Robot", hint: "It moves.", order: 9, answers: true },
  });
  expect(componentTypes.get("robot")).toEqual({
    id: "robot",
    name: "Robot",
    hint: "It moves.",
    order: 9,
    answers: true,
    offers: new Map(),
  });
  expect(resourceTypes.get("queue")?.offers.get("cloud")).toEqual({ cost: 0, backups: true });
});

it("lists the types in the order that their files ask for, then by name", () => {
  const { componentTypes } = read({
    [service]: { ...specOf(service), order: 1 },
    "types/components/alarm.yaml": { name: "Alarm", hint: "It rings.", order: 1, answers: false },
  });
  expect([...componentTypes.keys()]).toEqual([
    "alarm",
    "service",
    "web-app",
    "background-job",
    "scheduled-task",
  ]);
});

it("gives a component and a resource their types", () => {
  const { components, resources } = read({});
  expect(components.get("orders")?.type).toMatchObject({ id: "service", answers: true });
  expect(resources.get("shop-db")?.type).toMatchObject({ id: "database", suffix: "db" });
});

it.each([
  [undefined, "is missing"],
  ["none", "has a mistake"],
])("cannot read what has a type whose file is %j, and says which file", (file, why) => {
  const { resources, faults } = read({ [database]: file });
  expect(resources.has("shop-db")).toBe(false);
  expect(faults).toContainEqual({
    path: `${shop}/resources/shop-db.yaml`,
    project: "shop",
    text: `spec.type is “database”, and ${database} ${why}`,
  });
  expect(faults.filter(({ path }) => path === database)).toEqual(
    file === undefined ? [] : [{ path: database, text: "it does not hold fields" }],
  );
});

const at = (places: Document) => ({ ...specOf(database), places });

it.each([
  [service, { ...specOf(service), order: 0 }, "spec.order must be a whole number from 1 to 1000"],
  [
    service,
    { ...specOf(service), answers: undefined, answer: true },
    "spec.answer is not a field here, it must be answers",
  ],
  [database, { ...specOf(database), suffix: undefined }, "spec.suffix is missing"],
  [
    database,
    { ...specOf(database), suffix: "DB" },
    "spec.suffix must be small letters, numbers and dashes, 10 at most",
  ],
  [
    database,
    { ...specOf(database), settings: { gigabytes: { sizes: [] } } },
    "spec.settings.gigabytes.sizes must be a list of numbers, each more than zero",
  ],
  [
    database,
    { ...specOf(database), settings: { gigabytes: { sizes: [1, 0] } } },
    "spec.settings.gigabytes.sizes must be a list of numbers, each more than zero",
  ],
  [
    database,
    { ...specOf(database), settings: { gigabytes: { sizes: [1], usual: 0 } } },
    "spec.settings.gigabytes.usual must be more than zero",
  ],
  [service, { ...specOf(service), answers: undefined }, "spec.answers is missing"],
  [
    database,
    { ...specOf(database), suffix: "elevenchars" },
    "spec.suffix must be small letters, numbers and dashes, 10 at most",
  ],
  [
    database,
    { ...specOf(database), suffix: "previews" },
    "spec.suffix cannot be the end of the name of a preview",
  ],
  [database, at({ moon: { cost: 0 } }), "spec.places.moon is not a place of the platform"],
  [database, at({ home: { largest: 1 } }), "spec.places.home.cost is missing"],
  [database, at({ home: 0 }), "spec.places.home does not hold fields"],
  [
    database,
    at({ home: { cost: 0, largest: 0 } }),
    "spec.places.home.largest must be more than zero",
  ],
  [
    database,
    at({ cloud: { cost: 0, speaks: "SQLite" }, home: { cost: 0 } }),
    "spec.places.home.speaks is missing, and cloud has it",
  ],
  [
    database,
    at({ cloud: { cost: 0, speaks: "PostgreSQL" }, home: { cost: 0, speaks: "postgresql" } }),
    "spec.places.cloud.speaks is “PostgreSQL”, and home writes it “postgresql”",
  ],
  [
    database,
    { ...at({ cloud: { cost: 0 } }), keeper: "home" },
    "spec.keeper is “home”, and spec.places does not have it",
  ],
])("finds the fault in the type %s: %j", (path, spec, text) => {
  expect(read({ [path]: JSON.parse(JSON.stringify(spec)) }).faults).toContainEqual({ path, text });
});

it("still reads the types when the file of the platform has a mistake", () => {
  const { resourceTypes, faults } = read({ "platform.yaml": "none" });
  expect(resourceTypes.has("database")).toBe(true);
  expect(faults).toEqual([{ path: "platform.yaml", text: "it does not hold fields" }]);
});

it.each(["types/database.yaml", "types/resources/database.yml", "types/robots/arm.yaml"])(
  "does not pass over a type in the wrong place: %s",
  (path) => {
    expect(read({ [path]: "x" }).faults).toEqual([
      { path, text: "Atrium does not know this kind of file here" },
    ]);
  },
);

it("offers a type only where its file says so", () => {
  const { resourceTypes } = read(typesAt({ cloud: { database: { cost: 1 } } }));
  expect([...(resourceTypes.get("database")?.offers.keys() ?? [])]).toEqual(["cloud"]);
  expect(resourceTypes.get("queue")?.offers.size).toBe(0);
});

const release = `${shop}/releases/storefront.yaml`;
const image = `ghcr.io/lea/storefront:1.4.0@sha256:${"a".repeat(64)}`;

it("knows the file that says which version of a component runs on a cluster", () => {
  const { faults, taken, components } = read({ [release]: { image } });
  expect(faults).toEqual([]);
  expect(components.has("storefront")).toBe(true);
  expect(taken).toEqual(read({}).taken);
});

it.each([
  [release, { image: "ghcr.io/lea/storefront:1.4.0" }],
  [release, { image: `ghcr.io/lea/storefront:1.4.0@sha256:${"a".repeat(63)}` }],
  [release, { image: `ghcr.io/lea/storefront@sha256:${"a".repeat(64)}` }],
])("wants the version and the digest in a release: %s %j", (path, spec) => {
  expect(read({ [path]: spec }).faults).toEqual([
    {
      path,
      project: "shop",
      text: "spec.image must have a version and a digest, as in ghcr.io/lea/shop:1.4.0@sha256:…",
    },
  ]);
});

it("reads a release from a registry with a port", () => {
  expect(
    read({
      [release]: { image: `registry.example.com:5000/lea/storefront:1@sha256:${"b".repeat(64)}` },
    }).faults,
  ).toEqual([]);
});

it("reads a very long image as fast as a short one", () => {
  const start = performance.now();
  read({ [release]: { image: "a/".repeat(50_000) } });
  expect(performance.now() - start).toBeLessThan(1000);
});

it("does not take a component of another project for the one of a release", () => {
  const { faults } = read({
    "projects/zeta/project.yaml": { owner: "sam", members: {}, privacy: "private", runs: "cloud" },
    "projects/zeta/components/storefront.yaml": {
      type: "service",
      image: "a.example/b:1",
      runs: "cloud",
    },
    "projects/zeta/releases/storefront.yaml": { image },
  });
  expect(faults).toContainEqual({
    path: "projects/zeta/releases/storefront.yaml",
    project: "zeta",
    text: "zeta has no component called storefront",
  });
});

it("finds the release of what is not a component of its project", () => {
  const path = `${shop}/releases/atrium.yaml`;
  expect(read({ [path]: { image } }).faults).toEqual([
    { path, project: "shop", text: "shop has no component called atrium" },
  ]);
});
