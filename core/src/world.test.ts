import { expect, it } from "vitest";
import { shop, worldFor } from "./example.test-support.ts";

it("lets the owner and the members who may change it change a project, and nobody else", () => {
  const rights = (who: string) => {
    const { mayRetire, mayChange, mayLook } = worldFor(who);
    return [mayRetire("shop"), mayChange("shop"), mayLook("shop")];
  };
  expect(rights("lea")).toEqual([true, true, true]);
  expect(rights("sam")).toEqual([false, true, true]);
  expect(rights("kim")).toEqual([false, false, true]);
  expect(rights("noa")).toEqual([false, false, false]);
});

it("gives who runs the platform no right on the project of somebody else", () => {
  const { mayLook } = worldFor("sam", {
    [`${shop}/project.yaml`]: { owner: "lea", members: {}, privacy: "public", runs: "cloud" },
  });
  expect(mayLook("shop")).toBe(false);
});

it("lists what a person can change, without what is retired or cannot be read", () => {
  const retired = { since: "2026-12-01", until: "2026-12-31", by: "sam" };
  const names = (all: { name: string }[]) => all.map(({ name }) => name);
  const mine = worldFor("sam", {
    "projects/blog/project.yaml": {
      owner: "sam",
      members: {},
      privacy: "private",
      runs: "cloud",
      retired,
    },
    "projects/blog/components/site.yaml": {
      type: "web-app",
      repository: "a.example/b/c",
      runs: "cloud",
    },
    [`${shop}/components/orders.yaml`]: {
      type: "service",
      repository: "a.example/b/c",
      runs: "cloud",
      retired,
    },
    "projects/lost/components/thing.yaml": {},
  });
  expect(names(mine.projects)).toEqual(["atrium", "shop"]);
  expect(names(mine.components)).toEqual(["atrium", "storefront"]);
});

it("counts what a person spends on what still runs in every project they own", () => {
  const paid = { type: "service", image: "a.example/b:1", runs: "paid" };
  const changes = {
    [`${shop}/components/orders.yaml`]: paid,
    [`${shop}/resources/shop-db.yaml`]: { type: "database", runs: "paid" },
  };
  expect(worldFor("lea", changes).spent("lea")).toBe(12);
  const retired = { since: "2026-12-01", until: "2026-12-31", by: "lea" };
  expect(
    worldFor("lea", { ...changes, [`${shop}/components/orders.yaml`]: { ...paid, retired } }).spent(
      "lea",
    ),
  ).toBe(9);
});

it("says what cannot be counted for an owner", () => {
  expect(worldFor("lea").uncounted("lea")).toBeUndefined();
  const broken = { [`${shop}/components/orders.yaml`]: { type: "robot" } };
  expect(worldFor("lea", broken).uncounted("lea")).toBe(
    `${shop}/components/orders.yaml has a mistake.`,
  );
  expect(worldFor("lea", broken).uncounted("sam")).toBeUndefined();
  expect(worldFor("sam", { "people/lea.yaml": "none" }).uncounted("lea")).toBe(
    "people/lea.yaml has a mistake.",
  );
});

it("gives the limits of the platform to an owner who has no file any more", () => {
  expect(worldFor("sam").limitsOf("gone")).toEqual({ projects: 5, cost: 25 });
  expect(worldFor("sam").limitsOf("sam")).toBeUndefined();
});

it("tells a person only the faults of what they can change", () => {
  const broken = {
    [`${shop}/components/orders.yaml`]: { type: "robot" },
    "projects/blog/components/site.yaml": {},
  };
  const paths = (who: string) => worldFor(who, broken).faults.map(({ path }) => path);
  expect(paths("lea")).toEqual([`${shop}/components/orders.yaml`]);
  expect(paths("sam")).toHaveLength(2);
  expect(paths("kim")).toEqual([]);
});

it("tells the members who can change a project that its own file has a mistake", () => {
  const broken = {
    [`${shop}/project.yaml`]: {
      owner: "lea",
      members: { sam: "change", kim: "look" },
      privacy: "none",
      runs: "cloud",
    },
  };
  const paths = (who: string) => worldFor(who, broken).faults.map(({ path }) => path);
  expect(paths("lea")).toEqual([`${shop}/project.yaml`]);
  expect(paths("sam")).toEqual([`${shop}/project.yaml`]);
  expect(paths("kim")).toEqual([]);
});

it("does not name a project that a person cannot look at", () => {
  const hidden = { "projects/hidden/project.yaml": { owner: "lea", privacy: "none" } };
  expect(worldFor("sam", hidden).uncounted("lea")).toBe("A file of lea has a mistake.");
  expect(worldFor("lea", hidden).faults).toHaveLength(1);
});
