import { expect, it } from "vitest";
import { shop } from "./example.test-support.ts";
import { homeShop, prepareAs, retired } from "./example-paths.test-support.ts";
import type { PathId } from "./prepare.ts";

it("shows the questions with what is already chosen, and asks until they are answered", () => {
  const { questions, state, press, shown, fault } = prepareAs("sam", "project");
  expect(questions.map(({ key }) => key)).toEqual(["name", "audience", "need", "home", "place"]);
  expect(fault("name")).toBe("Write a name, for example garden.");
  expect([state, press, shown]).toEqual(["asking", undefined, undefined]);
});

it("refuses an answer to a question that is not asked, rather than forget it", () => {
  const { obstacle, press } = prepareAs("sam", "project", {
    name: "garden",
    audience: "everyone",
    home: "yes",
  });
  expect(obstacle).toEqual({
    title: "Atrium does not need the answer “home” here",
    text: "Leave it out, or change the answers before it.",
  });
  expect(press).toBeUndefined();
});

it("names a wrong answer before the ones that come after it", () => {
  const { state, fault } = prepareAs("sam", "project", {
    name: "garden",
    audience: "x",
    home: "no",
  });
  expect(state).toBe("asking");
  expect(fault("audience")).toContain("“x” is not a choice here");
});

it("sees another plan when a name, the day or the undo changes, and the same one otherwise", () => {
  const seen = (what: string, today?: string, changes = {}) =>
    prepareAs("lea", "retire", { what }, changes, { today }).seen;
  expect(seen("storefront")).toBe(seen("storefront"));
  expect(seen("storefront")).not.toBe(seen("orders"));
  expect(seen("storefront")).not.toBe(seen("storefront", "2026-12-30"));
  const opened = (changes = {}) => prepareAs("lea", "reach", { who: "platform" }, changes).seen;
  expect(opened()).not.toBe(
    opened({ [`${shop}/project.yaml`]: { ...homeShop, privacy: "private", runs: "cloud" } }),
  );
});

it("says what to do first when a person has no project to change", () => {
  const obstacle = (who: string, changes = {}, path: PathId = "component") =>
    prepareAs(who, path, {}, changes).obstacle;
  expect(obstacle("kim")).toMatchObject({
    title: "You can look, not change",
    text: "Ask lea, who owns shop, to let you change it.",
    way: { path: "project" },
  });
  expect(obstacle("noa")).toMatchObject({
    title: "First, start a project",
    way: { path: "project" },
  });
  expect(
    obstacle("lea", {
      [`${shop}/project.yaml`]: { ...homeShop, retired: { ...retired, until: "2026-12-28" } },
    }),
  ).toMatchObject({ title: "First, start a project" });
  expect(
    obstacle("kim", {
      [`${shop}/project.yaml`]: homeShop,
      "projects/yard/project.yaml": {
        owner: "kim",
        members: {},
        privacy: "private",
        runs: "cloud",
        retired,
      },
    }),
  ).toMatchObject({
    title: "Your project yard is retired",
    way: { path: "bring", answers: { what: "project:yard" } },
  });
});

it("names the file to correct when a project cannot be read", () => {
  const changes = { [`${shop}/components/orders.yaml`]: { type: "robot", runs: "cloud" } };
  expect(prepareAs("lea", "component", {}, changes).obstacle).toMatchObject({
    title: "A file of shop has a mistake",
    detail: expect.stringContaining("orders.yaml: spec.type must be one of"),
  });
  const sam = prepareAs("sam", "component", { project: "shop" }, changes);
  expect(sam.fault("project")).toContain("orders.yaml has a mistake");
  expect(prepareAs("noa", "component", {}, changes).obstacle?.title).toBe("First, start a project");
});

it.each(["reach", "endpoint", "live", "back", "retire"] as const)(
  "names the broken project in %s, even when another one is fine",
  (path) => {
    const changes = {
      [`${shop}/components/orders.yaml`]: { type: "service" },
      "projects/garden/project.yaml": { ...homeShop, runs: "home" },
    };
    const { obstacle, fault } = prepareAs(
      "lea",
      path,
      path === "retire" ? { what: "project:shop" } : {},
      changes,
    );
    if (path === "retire") expect(fault("what")).toContain("orders.yaml has a mistake");
    else expect(obstacle?.title).toBe("A file of shop has a mistake");
  },
);

it("lifts no limit when a project file cannot say whose it is", () => {
  const broken = {
    [`${shop}/project.yaml`]: "owner: lea: runs",
    "projects/garden/project.yaml": { ...homeShop, privacy: "private", runs: "paid" },
  };
  expect(prepareAs("lea", "project", {}, broken).obstacle?.title).toBe(
    "Your projects cannot be counted",
  );
  const paid = { project: "garden", name: "c", source: "a.example/b/c", place: "paid" };
  expect(prepareAs("lea", "component", paid, broken).obstacle?.title).toBe(
    "Your costs cannot be counted",
  );
  expect(prepareAs("lea", "component", { ...paid, place: "home" }, broken).state).toBe("ready");
  expect(prepareAs("sam", "component", { ...paid, project: "blog" }, broken).state).toBe("ready");
  const only = { [`${shop}/project.yaml`]: "owner: lea: runs" };
  expect(prepareAs("lea", "component", {}, only).obstacle?.title).toBe("A project cannot be read");
});

it("does not tell that a name is retired in a project that a person cannot look at", () => {
  const retiredPart = { type: "service", image: "a.example/b:1", runs: "cloud", retired };
  const changes = { "projects/blog/components/secret.yaml": retiredPart };
  const named = { project: "shop", name: "secret" };
  expect(prepareAs("lea", "component", named, changes).fault("name")).toBe(
    "secret exists already. Choose another name.",
  );
});

it("does not tell a stranger that the project of somebody else is retired", () => {
  const hidden = { ...homeShop, retired };
  expect(
    prepareAs("noa", "component", {}, { [`${shop}/project.yaml`]: hidden }).obstacle?.title,
  ).toBe("First, start a project");
});

it.each([
  ["project", { name: "garden" }],
  ["component", { project: "shop", name: "plants", source: "a.example/lea/plants" }],
  [
    "component",
    { project: "shop", name: "plants", from: "image", source: "a.example/lea/plants:1" },
  ],
  ["endpoint", { what: "storefront", name: "gifts.example.com" }],
] as const)("shows every text that was written before the press of %s: %j", (path, answers) => {
  const { questions, shown, state } = prepareAs("lea", path, answers);
  expect(state).toBe("ready");
  const written = questions.filter(({ choices }) => !choices).map(({ value }) => value);
  expect(written.length).toBeGreaterThan(0);
  const values = JSON.stringify(shown?.changes);
  for (const text of written) expect(values).toContain(text);
});
