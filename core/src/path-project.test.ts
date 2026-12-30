import { expect, it } from "vitest";
import type { Document } from "./documents.ts";
import { everyOffer, shop, typesAt } from "./example.test-support.ts";
import {
  type Changes,
  documentOf,
  limited,
  paidShop,
  prepareAs,
  retired,
} from "./example-paths.test-support.ts";

const yard = { owner: "kim", members: {}, privacy: "private", runs: "cloud" };

it("writes one file, with its owner, its privacy and where it runs", () => {
  const { written, state, row, undo, done } = prepareAs("lea", "project", { name: "garden" });
  expect(state).toBe("ready");
  expect(written).toEqual({
    "projects/garden/project.yaml": {
      owner: "lea",
      members: {},
      privacy: "private",
      runs: "cloud",
    },
  });
  expect(row("Has")).toBe("A preview for each branch, and Live");
  expect(row("Cost")).toBe("€0 while it is empty");
  expect(done("Who can open it")).toBe("Nobody yet. Open an endpoint to choose who");
  expect(undo).toEqual({
    text: "Retire it",
    path: "retire",
    answers: { what: "project:garden" },
  });
});

it("keeps at home what must stay there", () => {
  const { written } = prepareAs("sam", "project", { name: "garden", home: "yes" });
  expect(written).toMatchObject({
    "projects/garden/project.yaml": { privacy: "home", runs: "home" },
  });
  const cloud = prepareAs("sam", "project", { name: "garden", home: "yes", place: "cloud" });
  expect(cloud.fault("place")).toBe("It would leave your home. Choose At home.");
});

it("runs at home what only its owner opens", () => {
  const { written, done, warnings } = prepareAs("sam", "project", {
    name: "garden",
    audience: "me",
  });
  expect(written).toMatchObject({ "projects/garden/project.yaml": { runs: "home" } });
  expect(done("Who can open it")).toBe("Nobody yet. Open an endpoint to choose who");
  expect(warnings).toEqual([]);
  expect(prepareAs("sam", "project", { name: "garden", audience: "everyone" }).warnings).toEqual(
    [],
  );
});

it("runs beside the project it talks to, and says what a first component would cost", () => {
  const { written, row } = prepareAs(
    "sam",
    "project",
    { name: "garden", need: "project", with: "shop" },
    { [`${shop}/project.yaml`]: paidShop },
  );
  expect(written).toMatchObject({ "projects/garden/project.yaml": { runs: "paid" } });
  expect(row("Cost")).toBe("€0 while it is empty, about €3 a month with a first component");
  expect(row("Has")).toBe("Test. Atrium cannot put it live there yet");
});

it("does not offer a project to talk to when there is none", () => {
  expect(prepareAs("noa", "project", { name: "garden" }).choices("need")).toEqual([
    "nothing",
    "devices",
  ]);
});

it("opens to nobody yet, and warns that an open project at home needs the internet there", () => {
  const { warnings, done, written } = prepareAs("sam", "project", {
    name: "garden",
    audience: "everyone",
    need: "devices",
  });
  expect(warnings).toEqual([
    "Everyone can open it, but only while the internet at your home works.",
  ]);
  expect(written).toMatchObject({ "projects/garden/project.yaml": { privacy: "public" } });
  expect(done("Who can open it")).toBe("Nobody yet. Open an endpoint to choose who");
});

it("refuses a name that is taken, also by a retired project or by one that cannot be read", () => {
  const changes = {
    "projects/blog/project.yaml": { ...documentOf("projects/blog/project.yaml"), retired },
    "projects/lost/components/x.yaml": {},
  };
  const fault = (who: string, name: string, held: Changes = changes) =>
    prepareAs(who, "project", { name }, held).fault("name");
  const blog = { "projects/blog/project.yaml": changes["projects/blog/project.yaml"] };
  expect(fault("sam", "lost")).toBe("lost exists already. Choose another name.");
  expect(fault("sam", "blog")).toBe("blog is retired, and its name is kept. Choose another name.");
  expect(fault("lea", "blog", blog)).toBe("blog exists already. Choose another name.");
});

it("stops at the number of projects a person can have, retired ones aside", () => {
  const file = "projects/yard/project.yaml";
  expect(prepareAs("kim", "project", {}, { [file]: yard }).obstacle?.text).toContain(
    "You can have 1, and you have 1.",
  );
  expect(
    prepareAs("kim", "project", { name: "garden" }, { [file]: { ...yard, retired } }).state,
  ).toBe("ready");
  expect(
    prepareAs(
      "kim",
      "project",
      {},
      { [file]: { ...yard, runs: "moon" }, "people/kim.yaml": limited(1, 10) },
    ).obstacle?.title,
  ).toBe("You have reached your limit");
});

it("counts the new project among those that a person can have", () => {
  expect(prepareAs("lea", "project", { name: "garden" }).checks).toContainEqual({
    state: "ok",
    text: "It is project 2 of the 5 you can have",
  });
  expect(prepareAs("sam", "project", { name: "garden" }).checks).toHaveLength(1);
});

it("says why no place can hold it", () => {
  const platform = documentOf("platform.yaml");
  const { cloud } = platform.places as Record<string, Document>;
  const { obstacle } = prepareAs(
    "lea",
    "project",
    { name: "garden", home: "yes" },
    {
      "platform.yaml": { ...platform, places: { cloud: cloud ?? {} } },
      ...typesAt({ cloud: everyOffer.cloud }),
    },
  );
  expect(obstacle?.text).toContain("Cloudflare: it would leave your home.");
});

it("gives the reason and the cost of each place apart", () => {
  const { question } = prepareAs("sam", "project", { name: "garden" });
  expect(question("place")?.choices).toEqual([
    {
      value: "cloud",
      text: "Cloudflare",
      why: "The cheapest that people can reach from anywhere",
      cost: "€0 while it is empty",
    },
    {
      value: "paid",
      text: "Google Cloud",
      why: "It costs more",
      cost: "€0 while it is empty, about €3 a month with a first component",
    },
    {
      value: "home",
      text: "At home",
      why: "It stops when your internet does",
      cost: "€0 while it is empty",
    },
  ]);
});

it("tells the price of the first type that each place offers", () => {
  const page = {
    name: "Page",
    hint: "It only shows.",
    order: 1,
    answers: true,
    places: { cloud: { cost: 1 } },
  };
  const changes = { "types/components/a-page.yaml": page };
  const { question } = prepareAs("sam", "project", { name: "garden" }, changes);
  const costs = question("place")?.choices?.map(({ value, cost }) => [value, cost]);
  expect(costs).toContainEqual([
    "cloud",
    "€0 while it is empty, about €1 a month with a first component",
  ]);
  expect(costs).toContainEqual([
    "paid",
    "€0 while it is empty, about €3 a month with a first component",
  ]);
});
