import { expect, it } from "vitest";
import { list, lower, nameFault } from "./words.ts";

it("lists things as a person would", () => {
  expect([[], ["a"], ["a", "b"], ["a", "b", "c"]].map(list)).toEqual([
    "",
    "a",
    "a and b",
    "a, b and c",
  ]);
  expect(lower("Web app")).toBe("web app");
});

it.each([
  ["", "Write a name, for example garden."],
  ["My Shop", "Use small letters, numbers and dashes. Try my-shop."],
  ["shop-", "Use small letters, numbers and dashes. Try shop."],
  ["a--b", "Use small letters, numbers and dashes. Try a-b."],
  ["Été", "Use small letters, numbers and dashes. Try ete."],
  ["***", "Use small letters, numbers and dashes. Try garden."],
  ["a".repeat(33), "Use 32 characters or fewer."],
  ["shop", "shop exists already. Choose another name."],
])("explains what is wrong with the name “%s”", (name, fault) => {
  expect(nameFault(name, "garden", (taken) => taken === "shop")).toBe(fault);
});

it("accepts a good name, also one that JavaScript knows", () => {
  for (const name of ["garden", "a", "2fa", "constructor"]) {
    expect(nameFault(name, "garden", () => false)).toBeUndefined();
  }
});
