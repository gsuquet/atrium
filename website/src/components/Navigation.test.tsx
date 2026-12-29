import { expect, it } from "vitest";
import { find, open, texts } from "../testing.ts";
import { Navigation } from "./Navigation.tsx";

it("says on which page you are", () => {
  const root = open(() => <Navigation current="Projects" />);
  expect(texts(root, "a")).toEqual(["Home", "Paths", "Projects", "Activity"]);
  expect(texts(root, "[aria-current=page]")).toEqual(["Projects"]);
  expect(find(root, "[aria-current]").getAttribute("href")).toBe("/projects");
});

it("has Platform for those who also run it", () => {
  const root = open(() => <Navigation current="Home" runsThePlatform />);
  expect(texts(root, "a")).toEqual(["Home", "Paths", "Projects", "Platform", "Activity"]);
});
