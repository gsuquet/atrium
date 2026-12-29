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
  const retired = { on: "2026-12-01", until: "2026-12-31", by: "sam" };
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
  const retired = { on: "2026-12-01", until: "2026-12-31", by: "lea" };
  expect(
    worldFor("lea", { ...changes, [`${shop}/components/orders.yaml`]: { ...paid, retired } }).spent(
      "lea",
    ),
  ).toBe(9);
});

it("compares a new cost with the limit of the owner, whoever adds it", () => {
  const { costCheck } = worldFor("sam");
  expect(costCheck("lea", 25)).toEqual({
    state: "ok",
    text: "€0 now, €25 after. The limit is €25 a month",
  });
  expect(costCheck("lea", 26)).toEqual({
    state: "bad",
    text: "€0 now, €26 after. The limit is €25 a month",
  });
  expect(costCheck("sam", 260)).toEqual({ state: "ok", text: "It costs €260 a month, was €0" });
  expect(costCheck("gone", 26)).toMatchObject({ state: "bad" });
});

it("lets somebody above a new, lower limit do what costs nothing more", () => {
  const { costCheck } = worldFor("lea", {
    "people/lea.yaml": { limits: { projects: 5, cost: 0 } },
    [`${shop}/components/orders.yaml`]: { type: "service", image: "a.example/b:1", runs: "paid" },
  });
  expect(costCheck("lea", 0)).toEqual({ state: "ok", text: "It costs nothing more" });
});
