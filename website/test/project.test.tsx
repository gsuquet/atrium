import { filesOf } from "@atrium/core";
import { expect, it, vi } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { atrium, find, isAt, key, press, pressable, see, texts } from "./atrium.tsx";

const goLive = { what: "storefront", version: "c4" };
const newCache = { project: "shop", what: "cache", use: ["orders"] };

const sectionOf = (root: HTMLElement, title: string) => {
  const section = [...root.querySelectorAll("section")].find(
    (one) => one.querySelector("h2")?.textContent === title,
  );
  if (!section) throw new Error(`No section ${title}, only ${texts(root, "h2")}`);
  return section;
};

const partOf = (root: HTMLElement, name: string) => {
  const part = [...root.querySelectorAll("li")].find(
    (one) => one.querySelector("h3")?.textContent === name,
  );
  if (!part) throw new Error(`No part ${name}`);
  return part.textContent;
};

const tabs = (root: HTMLElement) => texts(root, "[role=tab]");
const mistaken = {
  ...documents,
  ...filesOf({
    "projects/shop/components/orders.yaml": { type: "webapp" },
  }),
};
const kept = { since: "2026-12-01", until: "2999-01-31", by: "lea" };
const gone = { since: "2026-01-01", until: "2026-01-31", by: "lea" };
const shopWith = (more: object) => ({
  ...documents,
  ...filesOf({
    "projects/shop/project.yaml": {
      owner: "lea",
      members: { sam: "change" },
      privacy: "public",
      runs: "cloudflare",
      ...more,
    },
  }),
});

it("gives short answers that lead to the tabs", async () => {
  const root = atrium().visit("/projects/shop");
  await see(root, "3 components and 2 resources", "About €12 a month", "3 changes wait");
  expect(root.textContent).toContain("1 stopped, 1 ready and 1 checking");
  expect(find(root, "h1").textContent).toBe("shop");
  find(root, "main a[href='/projects/shop/cost']").click();
  await isAt("/projects/shop/cost");
  expect(pressable(root, "Cost").getAttribute("aria-selected")).toBe("true");
});

it("opens each tab at its own address, and keeps the focus on it", async () => {
  const root = atrium().visit("/projects/shop");
  await see(root, "shop.example.com");
  expect(tabs(root)).toEqual(["Overview", "Components", "Cost", "Changes"]);
  pressable(root, "Overview").focus();
  key("ArrowRight");
  await isAt("/projects/shop/components");
  await see(root, "Resources");
  expect(document.activeElement?.textContent).toBe("Components");
  history.back();
  await isAt("/projects/shop");
});

it("leads from an address to its page, and shows no closed one", async () => {
  const root = atrium({
    documents: {
      ...documents,
      ...filesOf({
        "projects/shop/endpoints/old.example.com.yaml": { to: "orders", openTo: "nobody" },
      }),
    },
  }).visit("/projects/shop");
  await see(root, "shop.example.com");
  expect(root.textContent).not.toContain("old.example.com");
  press(root, "shop.example.com");
  await isAt("/projects/shop/endpoints/shop.example.com");
});

it("shows the changes that wait, and leads to the versions of the component", async () => {
  const root = atrium().visit("/projects/shop");
  await see(root, "Waiting");
  expect(texts(sectionOf(root, "Waiting"), "li strong")).toEqual([
    "dark-menu",
    "gift-cards",
    "stock",
  ]);
  find(sectionOf(root, "Waiting"), "li a").click();
  await isAt("/projects/shop/components/storefront/versions");
});

it("shows a change of mine that stopped, and lets me try again", async () => {
  const started = atrium({ checks: "wait" });
  const id = await started.walk("resource", newCache);
  const root = started.visit("/projects/shop");
  await see(root, "Changing", "Add shop-cache to shop");
  started.finishChecks(id, "test");
  dispatchEvent(new Event("online"));
  await see(root, "Change stopped", "Not done: Add shop-cache to shop", "The check “test” failed.");
  expect(tabs(root)).toContain("Changes, needs a look");
  press(root, "Look at it");
  await isAt(`/changes/${id}`);
});

it("offers the way back when a change failed after it was saved", async () => {
  const started = atrium();
  const id = await started.walk("live", goLive);
  started.deliver(id, {
    state: "failed",
    while: "starting",
    error: "It does not start",
    stillRuns: false,
  });
  const root = started.visit("/projects/shop");
  await see(root, "It does not start.");
  expect(root.textContent).not.toContain("Try again");
  press(root, "Go back to delivery-dates");
  await vi.waitFor(() => expect(location.pathname).toBe("/paths/back"));
});

it("does not ask others to act on a change that is not theirs", async () => {
  const started = atrium({ checks: "wait" });
  const id = await started.walk("live", goLive);
  started.finishChecks(id, "test");
  const change = await started.adapters.code.change(id);
  if (!change) throw new Error("No change");
  started.adapters.code.changes = async () => [
    { ...change, pressed: { ...change.pressed, by: "sam" } },
  ];
  const root = started.visit("/projects/shop");
  await see(root, "3 changes wait");
  expect(root.textContent).not.toContain("Not done");
});

it("names a file with a mistake, on the project and its Components tab", async () => {
  const root = atrium({ documents: mistaken }).visit("/projects/shop");
  await see(root, "A file has a mistake", "projects/shop/components/orders.yaml");
  expect(tabs(root)).toContain("Components, needs a look");
  find(root, "[role=tab]:nth-child(2)").click();
  await isAt("/projects/shop/components");
  await see(root, "projects/shop/components/orders.yaml");
});

it("lists what is in the project, with what is known of it", async () => {
  const root = atrium().visit("/projects/shop/components");
  await see(root, "storefront");
  for (const words of ["Web app, on Cloudflare", "delivery-dates", "Previews2"]) {
    expect(partOf(root, "storefront")).toContain(words);
  }
  expect(partOf(root, "mailer")).toContain("mailer:1.3.0");
  expect(partOf(root, "shop-db")).toContain("1 GB");
  expect(partOf(root, "shop-db")).toContain("orders and storefront");
  expect(sectionOf(root, "Addresses").textContent).toContain("Everyone on the internet");
  expect(root.textContent).not.toContain("Works");
  press(root, "shop-db");
  await isAt("/projects/shop/resources/shop-db");
});

it("says so when the versions cannot be read", async () => {
  const started = atrium();
  started.adapters.code.versions = async () => {
    throw new Error("No answer");
  };
  const root = started.visit("/projects/shop/components");
  await see(root, "Cannot be read now");
  press(root, "Overview");
  await see(root, "Atrium cannot read the versions now");
  expect(root.textContent).not.toContain("No change waits");
});

it("draws the project as a map that has its own address", async () => {
  const root = atrium({
    documents: {
      ...documents,
      ...filesOf({
        "projects/shop/endpoints/old.example.com.yaml": { to: "orders", openTo: "nobody" },
      }),
    },
  }).visit("/projects/shop/components");
  await see(root, "storefront");
  press(root, "Map");
  await isAt("/projects/shop/components?view=map");
  await vi.waitFor(() => find(root, ".project-map"));
  expect(find(root, ".project-map").textContent).toContain("uses shop-db");
  expect(find(root, ".project-map").textContent).toContain("shop.example.com");
  expect(find(root, ".project-map").textContent).not.toContain("old.example.com");
  press(root, "List");
  await isAt("/projects/shop/components");
  await see(root, "Used by");
  expect(root.querySelector(".project-map") === null).toBe(true);
});

it("opens the map from its address", async () => {
  const root = atrium().visit("/projects/shop/components?view=map");
  await see(root, "uses shop-queue");
  expect(pressable(root, "Map").getAttribute("aria-pressed")).toBe("true");
});

it("leads to what can be added, with the project answered", async () => {
  const root = atrium({ person: "sam" }).visit("/projects/shop/components");
  await see(root, "Add a component", "Open an endpoint");
  press(root, "Add a resource");
  await isAt("/paths/resource?project=shop");
});

it("offers nothing to add to who may only look", async () => {
  const root = atrium().visit("/projects/blog/components");
  await see(root, "site");
  expect(root.textContent).not.toContain("Add a component");
  expect(root.textContent).toContain("sam owns it, and you may look");
});

it("leads an empty project to its first component", async () => {
  const started = atrium({ person: "ana" });
  await started.walk("project", { name: "garden" });
  const root = started.visit("/projects/garden");
  await see(root, "Nothing is in it yet");
  press(root, "Add a component");
  await isAt("/paths/component?project=garden");
});

it("says what the project costs, what it goes to, and what is left of my limit", async () => {
  const root = atrium().visit("/projects/shop/cost");
  await see(root, "What it goes to", "€12 of €25", "€13 left", "all your projects");
  expect(texts(sectionOf(root, "What it goes to"), "dt")[0]).toBe("shop-queue");
  expect(texts(sectionOf(root, "What it goes to"), "dt")).toHaveLength(5);
});

it("shows my limit only for a project that counts in it", async () => {
  const root = atrium({ person: "sam" }).visit("/projects/shop/cost");
  await see(root, "What it goes to", "It counts in the costs of lea");
  expect(root.textContent).not.toContain("left");
  const own = atrium({ person: "sam" }).visit("/projects/blog/cost");
  await see(own, "You have no limit");
});

it("says so when my costs cannot be counted", async () => {
  const root = atrium({ documents: mistaken }).visit("/projects/shop/cost");
  await see(root, "cannot be counted");
  expect(root.textContent).not.toContain("left");
});

it("shows what waits, what goes on and what was done, by day", async () => {
  const started = atrium({ checks: "wait" });
  const first = await started.walk("resource", newCache);
  started.finishChecks(first);
  const next = await started.walk("live", goLive);
  const root = started.visit("/projects/shop/changes");
  await see(root, "Waiting", "Now", "Today", "By you");
  expect(texts(sectionOf(root, "Now"), "li strong")).toEqual(["Put gift-cards live on storefront"]);
  expect(texts(sectionOf(root, "Before"), "li strong")).toEqual(["Add shop-cache to shop"]);
  find(root, `main a[href="/changes/${next}"]`).click();
  await isAt(`/changes/${next}`);
});

it("says so when nothing changed yet", async () => {
  await see(atrium().visit("/projects/blog/changes"), "Nothing changed yet");
});

it("says that a project is retired, and leads to bringing it back", async () => {
  const root = atrium({ documents: shopWith({ retired: kept }) }).visit("/projects/shop");
  await see(root, "shop is retired", "until 31 January 2999");
  expect(root.textContent).not.toContain("shop.example.com");
  press(root, "Components");
  await see(root, "storefront");
  expect(root.textContent).not.toContain("Add a component");
  press(root, "Overview");
  await see(root, "Bring it back");
  press(root, "Bring it back");
  await isAt("/paths/bring?what=project%3Ashop");
});

it("offers no way back that does not exist", async () => {
  const late = atrium({ documents: shopWith({ retired: gone }) }).visit("/projects/shop");
  await see(late, "It cannot come back");
  expect(() => pressable(late, "Bring it back")).toThrow();
  const other = atrium({ person: "sam", documents: shopWith({ retired: kept }) }).visit(
    "/projects/shop",
  );
  await see(other, "Only lea can bring it back");
  expect(() => pressable(other, "Bring it back")).toThrow();
});

it("shows apart what is retired in a project", async () => {
  const started = atrium();
  await started.walk("retire", { what: "mailer" });
  const root = started.visit("/projects/shop/components");
  await see(root, "storefront", "Kept until");
  expect(partOf(sectionOf(root, "Retired"), "mailer")).toContain("Background job");
  press(root, "Overview");
  await see(root, "2 components and 2 resources");
});

it("says so when there is no such project, or I may not look at it", async () => {
  await see(atrium().visit("/projects/nowhere"), "Nothing here");
  await see(atrium().visit("/projects/smart-home"), "Nothing here");
});
