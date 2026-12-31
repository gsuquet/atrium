import { flush } from "solid-js";
import { expect, it } from "vitest";
import { atrium, find, isAt, press, see, texts } from "./atrium.tsx";

function search(root: ParentNode, words: string) {
  const field = find<HTMLInputElement>(root, "input");
  field.value = words;
  field.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flush();
}

const titles = (root: ParentNode) => texts(root, ".row strong");

it("shows what you need most, then every path in its group", async () => {
  const root = atrium().visit("/paths");
  await see(root, "What do you want to do?", "You need these most", "All 8 paths");
  expect(texts(root, "summary h2")).toEqual(["Create", "Change", "End"]);
  await see(root, "Start a project, Add a component, Add a resource and 1 more");
  press(root, "Put it live");
  await isAt("/paths/live");
});

it("finds a path by its name, by what it gives and by another word", async () => {
  const root = atrium().visit("/paths");
  await see(root, "All 8 paths");
  search(root, "Endpoint");
  expect(titles(root)).toEqual(["Open an endpoint"]);
  search(root, "website");
  expect(titles(root)).toEqual(["Add a component"]);
  search(root, "undo");
  expect(titles(root)).toEqual(["Go back a version"]);
  search(root, "analytics");
  expect(titles(root)).toEqual(["Add a resource"]);
  expect(root.textContent).not.toContain("You need these most");
});

it("keeps the search in the address", async () => {
  const root = atrium().visit("/paths?find=undo");
  await see(root, "Go back a version", "1 path");
  expect(find<HTMLInputElement>(root, "input").value).toBe("undo");
  search(root, "web site");
  expect(location.search).toBe("?find=web+site");
  search(root, "");
  expect(location.search).toBe("");
  await see(root, "All 8 paths");
});

it("says so when no path answers, and leads back to all of them", async () => {
  const root = atrium().visit("/paths?find=pizza");
  await see(root, "No path answers “pizza”");
  press(root, "Show all the paths");
  await see(root, "All 8 paths");
  expect(document.activeElement).toBe(find(root, "input"));
});

it("lists what you cannot do yet, with why, and still leads to it", async () => {
  const root = atrium({ person: "ana" }).visit("/paths");
  await see(root, "First, start a project", "Not yet");
  expect(texts(root, ".path-stack a")).toEqual(["Start a project"]);
  search(root, "live");
  const link = [...root.querySelectorAll("a")].find((one) =>
    one.textContent.includes("Put it live"),
  );
  link?.click();
  await isAt("/paths/live");
});
