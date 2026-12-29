import { createSignal, flush } from "solid-js";
import { expect, it } from "vitest";
import { find, open, pressable, texts } from "../testing.ts";
import { PathStack, VersionStack } from "./Stack.tsx";

it("opens a path from its layer", () => {
  const root = open(() => (
    <PathStack
      layers={[
        { title: "Add a component", icon: "package-plus", href: "/paths/add-a-component" },
        { title: "Deploy a version", icon: "rocket", href: "/paths/deploy-a-version" },
      ]}
    />
  ));
  expect(texts(root, "li")).toEqual(["Add a component", "Deploy a version"]);
  expect(find(root, "a").getAttribute("href")).toBe("/paths/add-a-component");
});

it("says what is on each layer, and whether it works", () => {
  const root = open(() => (
    <VersionStack
      layers={[
        { title: "Test", detail: "1.3.1", status: { state: "works", word: "Works" } },
        { title: "Live", detail: "1.3.0", status: { state: "ready", word: "Behind" } },
      ]}
    />
  ));
  expect(texts(root, "li")).toEqual(["Test1.3.1Works", "Live1.3.0Behind"]);
});

it("keeps the focus when the same layers come again", () => {
  const layers = () => [{ title: "Start a project", icon: "folder-plus" as const, href: "/start" }];
  const [shown, setShown] = createSignal(layers());
  const root = open(() => <PathStack layers={shown()} />);
  const start = pressable(root, "Start a project");
  start.focus();
  setShown(layers());
  flush();
  expect(document.activeElement).toBe(start);
});
