import { expect, it } from "vitest";
import { agree, list, lower, monthly, nameFault } from "./words.ts";

it("lists things as a person would", () => {
  expect([[], ["a"], ["a", "b"], ["a", "b", "c"]].map(list)).toEqual([
    "",
    "a",
    "a and b",
    "a, b and c",
  ]);
  expect(lower("Web app")).toBe("web app");
  expect(lower("Git storage")).toBe("Git storage");
});

it.each([
  ["", "Write a name, for example garden."],
  ["My Shop", "Use small letters, numbers and dashes. Try my-shop."],
  ["shop-", "Use small letters, numbers and dashes. Try shop."],
  ["a--b", "Use small letters, numbers and dashes. Try a-b."],
  ["Été", "Use small letters, numbers and dashes. Try ete."],
  ["***", "Use small letters, numbers and dashes. Try garden."],
  ["a".repeat(33), "Use 32 characters or fewer."],
  [`${"A".repeat(31)}-b`, `Use small letters, numbers and dashes. Try ${"a".repeat(31)}.`],
  ["shop", "It is taken."],
])("explains what is wrong with the name “%s”", (name, fault) => {
  expect(nameFault(name, "garden", (name) => (name === "shop" ? "It is taken." : undefined))).toBe(
    fault,
  );
});

it("accepts a good name, also one that JavaScript knows", () => {
  for (const name of ["garden", "a", "2fa", "constructor"]) {
    expect(nameFault(name, "garden", () => undefined)).toBeUndefined();
  }
});

it("says an amount to the cent, and one thing or many", () => {
  expect([0, 3, 0.1 + 0.2].map(monthly)).toEqual(["€0", "About €3 a month", "About €0.3 a month"]);
  expect([[1], [1, 2]].map((items) => agree(items, "stops", "stop"))).toEqual(["stops", "stop"]);
});
