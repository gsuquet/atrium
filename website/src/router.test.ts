import type { Answers } from "@atrium/core";
import { expect, it } from "vitest";
import { answersIn, hrefs, match, searchFor } from "./router.ts";

it("finds the names in an address", () => {
  expect(match("/projects/:project", "/projects/shop")).toEqual({ project: "shop" });
  expect(match("/projects/:project", "/projects/shop/")).toEqual({ project: "shop" });
  expect(match("/projects/:project", "/projects/a%2Fb")).toEqual({ project: "a/b" });
  expect(match("/projects/:project", "/projects")).toBeUndefined();
  expect(match("/projects/:project", "/projects/%E0%A4%A")).toBeUndefined();
  expect(match("/", "/")).toEqual({});
});

it("keeps every answer in the address, a list as a list", () => {
  const all: Answers[] = [
    {},
    { name: "garden" },
    { name: "" },
    { use: ["one"] },
    { use: [] },
    { what: "project:shop", use: ["a&b", "c d"] },
  ];
  for (const answers of all) {
    expect(answersIn(searchFor(answers))).toEqual(answers);
  }
});

it("leads to a path with its answers", () => {
  expect(hrefs.path({ path: "back", answers: { what: "orders", version: "o1" } })).toBe(
    "/paths/back?what=orders&version=o1",
  );
  expect(hrefs.path({ path: "project" })).toBe("/paths/project");
});

it("leads to the lists of paths and projects", () => {
  expect(hrefs.paths()).toBe("/paths");
  expect(hrefs.projects()).toBe("/projects");
});
