import { filesOf } from "@atrium/core";
import { afterEach, expect, it, vi } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { atrium, find, isAt, press, pressable, see, texts } from "./atrium.tsx";

const failed = {
  state: "failed",
  while: "starting",
  error: "It did not start",
  stillRuns: true,
} as const;

const hrefOf = (root: ParentNode, words: string) => {
  const link = [...root.querySelectorAll("a")].find(({ textContent }) =>
    textContent.includes(words),
  );
  return link?.getAttribute("href");
};

const greetedAt = async (hour: number) => {
  vi.spyOn(Date.prototype, "getHours").mockReturnValue(hour);
  const root = atrium().visit("/");
  await see(root, "Lea");
  return find(root, "h1").textContent;
};

afterEach(() => vi.restoreAllMocks());

it("greets you by the hour", async () => {
  expect(await greetedAt(8)).toBe("Good morning, Lea");
  expect(await greetedAt(14)).toBe("Good afternoon, Lea");
  expect(await greetedAt(21)).toBe("Good evening, Lea");
  expect(await greetedAt(2)).toBe("Good evening, Lea");
});

it("shows your projects, what they hold and what they cost", async () => {
  const root = atrium().visit("/");
  await see(root, "3 components and 2 resources, about €12 a month");
  await see(root, "You use €12 of your €25 a month");
  await see(root, "1 component, €0 a month. You may only look");
  expect(hrefOf(root, "3 components")).toBe("/projects/shop");
  expect(root.textContent).not.toContain("Works");
});

it("shows the changes that wait, the stopped ones first", async () => {
  const root = atrium().visit("/");
  await see(root, "1 stopped, 1 ready, 1 checking");
  const names = texts(root, "strong").filter((name) =>
    ["dark-menu", "gift-cards", "stock"].includes(name),
  );
  expect(names).toEqual(["dark-menu", "gift-cards", "stock"]);
  expect(hrefOf(root, "dark-menu")).toBe("/projects/shop/components/storefront/versions");
  expect(hrefOf(root, "stock")).toBe("/projects/shop/components/orders/versions");
});

it("offers what you can do now", async () => {
  const root = atrium().visit("/");
  await see(root, "Add a component", "Put it live", "Start a project");
  expect(root.textContent).not.toContain("Retire something");
  press(root, "Add a component");
  await isAt("/paths/component");
});

it("puts the first thing that needs you before the others", async () => {
  const { walk, deliver, visit } = atrium();
  const garden = await walk("project", { name: "garden" });
  const live = await walk("live", { what: "storefront", version: "c4" });
  deliver(garden, failed);
  deliver(live, failed);
  const root = visit("/");
  await see(root, "2 things to look at, this one first", "After that", "It did not start.");
  expect(pressable(root, "Find out why").getAttribute("href")).toBe(`/changes/${live}`);
  expect(hrefOf(root, "garden")).toBe(`/changes/${garden}`);
});

it("lets you try again what another change stopped", async () => {
  const { walk, finishChecks, visit } = atrium({ checks: "wait" });
  const first = await walk("project", { name: "garden" });
  const second = await walk("project", { name: "kitchen" });
  finishChecks(first);
  finishChecks(second);
  const root = visit("/");
  await see(root, "One thing to look at", "Another change came first");
  expect(pressable(root, "Try again").getAttribute("href")).toContain("name=kitchen");
  expect(pressable(root, "Find out why").getAttribute("href")).toBe(`/changes/${second}`);
});

it("says which file has a mistake, and what is wrong", async () => {
  const root = atrium({
    documents: {
      ...documents,
      ...filesOf({ "projects/shop/components/orders.yaml": { type: "robot" } }),
    },
  }).visit("/");
  await see(root, "One thing to look at", "A file of shop has a mistake");
  await see(root, "projects/shop/components/orders.yaml", "Correct it in Git");
  expect(root.textContent).toContain("Mistake");
});

it("shows a retired project as retired, after the others", async () => {
  const { walk, visit } = atrium();
  await walk("project", { name: "garden" });
  await walk("retire", { what: "project:garden" });
  const root = visit("/");
  await see(root, "garden", "Retired");
  expect(hrefOf(root, "garden")).toBe("/projects/garden");
});

it("starts the first visit with a project, within your limits", async () => {
  const root = atrium({ person: "ana" }).visit("/");
  await see(root, "Welcome, Ana", "Your first visit", "Start with a project");
  await see(root, "You can start 2 projects, for up to €10 a month in all.");
  expect(root.textContent).not.toContain("already");
  expect(root.textContent).not.toContain("Waiting changes");
  press(root, "Start a project");
  await isAt("/paths/project");
});

it("is no first visit once something of yours needs you", async () => {
  const { walk, finishChecks, visit } = atrium({ person: "ana", checks: "wait" });
  finishChecks(await walk("project", { name: "garden" }), "names");
  const root = visit("/");
  await see(root, "Ana", "You have no project yet");
  expect(root.textContent).not.toContain("Your first visit");
});

it("tells of your own change while it runs and when it stopped", async () => {
  const { walk, finishChecks, visit } = atrium({ person: "ana", checks: "wait" });
  const id = await walk("project", { name: "garden" });
  const root = visit("/");
  await see(root, "1 change of yours is on the way", "Start a project called garden");
  expect(hrefOf(root, "Start a project called garden")).toBe(`/changes/${id}`);
  finishChecks(id, "names");
  dispatchEvent(new Event("online"));
  await see(root, "1 change of yours stopped");
  expect(root.textContent).not.toContain("Nothing needs you");
});

it("says of a project what the page of the projects says", async () => {
  const { walk, visit } = atrium({ checks: "wait" });
  await walk("live", { what: "storefront", version: "c4" });
  const root = visit("/");
  await see(root, "Changing");
  expect(find(root, 'a[href="/projects/shop"]').textContent).toContain("Changing");
});

it("does not say that nothing waits when the versions cannot be read", async () => {
  const { adapters, visit } = atrium();
  adapters.code.versions = async () => {
    throw new Error("Git is silent");
  };
  const root = visit("/");
  await see(root, "Atrium cannot read every version now. Look again in a moment.");
  expect(root.textContent).not.toContain("Nothing is waiting");
});

it("does not say that nothing needs you above a change that stopped", async () => {
  const root = atrium().visit("/");
  await see(root, "dark-menu");
  expect(root.textContent).not.toContain("Nothing needs you");
  await see(root, "1 waiting change is stopped");
});

it("says that nothing needs you when nothing waits stopped", async () => {
  await see(atrium({ person: "sam", versions: {} }).visit("/"), "Nothing needs you");
});

it("leaves what waits in a retired project out", async () => {
  const { walk, visit } = atrium();
  await walk("retire", { what: "project:shop" });
  const root = visit("/");
  await see(root, "Retired", "Nothing is waiting");
  expect(root.textContent).not.toContain("dark-menu");
});

it("does not call a project retired before it is", async () => {
  const { walk, visit, deliver } = atrium();
  const id = await walk("retire", { what: "project:shop" });
  deliver(id, { ...failed, stillRuns: true });
  const stopped = visit("/");
  await see(stopped, "Change stopped", "3 components and 2 resources");
  expect(stopped.textContent).not.toContain("Retired");
  deliver(id, { state: "building" });
  const moving = visit("/");
  await see(moving, "Changing");
  expect(moving.textContent).not.toContain("Retired");
});
