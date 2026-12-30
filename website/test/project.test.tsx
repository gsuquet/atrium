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

const failed = {
  state: "failed",
  while: "starting",
  error: "No answer",
  stillRuns: true,
} as const;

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
  expect(root.textContent).toContain("1 stopped, 1 ready, 1 checking");
  expect(find(root, "h1").textContent).toBe("shop");
  find(root, "main a[href='/projects/shop/cost']").click();
  await isAt("/projects/shop/cost");
  expect(pressable(root, "Cost").getAttribute("aria-selected")).toBe("true");
});

it("opens each tab at its own address, and keeps the focus on it", async () => {
  const root = atrium().visit("/projects/shop");
  await see(root, "shop.example.com");
  expect(tabs(root)).toEqual(["Overview", "Components", "Cost", "Changes, needs a look"]);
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
  press(root, "Find out why");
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
  expect(partOf(root, "shop-db")).toContain("0.5 GB");
  expect(partOf(root, "shop-db")).toContain("orders and storefront");
  for (const name of ["shop-db", "shop-queue"]) {
    expect(partOf(root, name)).not.toMatch(/Cloudflare|Google Cloud|At home/);
  }
  expect(sectionOf(root, "Endpoints").textContent).toContain("Everyone on the internet");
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
  await see(root, "Atrium cannot read every version now");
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

it("shows a stop that a muted project hides from the bell", async () => {
  const started = atrium({ checks: "wait" });
  started.finishChecks(await started.walk("resource", newCache), "test");
  localStorage.setItem("atrium-muted", '["shop"]');
  localStorage.setItem("atrium-person", '"lea"');
  const root = started.visit("/projects/shop");
  await see(root, "Change stopped", "Not done: Add shop-cache to shop");
  expect(pressable(root, "Try again").getAttribute("href")).toContain("/paths/resource?");
});

it("says the same of a component as its own page, also when somebody else changes it", async () => {
  const started = atrium({ person: "sam", checks: "wait" });
  const use = { project: "shop", what: "queue", how: "shop-queue", use: ["orders"] };
  const id = await started.walk("resource", use);
  const running = started.visit("/projects/shop/components");
  await see(running, "storefront");
  expect(partOf(running, "orders")).toContain("Changing");
  expect(partOf(running, "shop-queue")).toContain("Changing");
  started.finishChecks(id, "test");
  const change = await started.adapters.code.change(id);
  if (!change) throw new Error("No change");
  started.adapters.code.changes = async () => [
    { ...change, pressed: { ...change.pressed, by: "lea" } },
  ];
  const list = started.visit("/projects/shop/components");
  await see(list, "storefront");
  expect(partOf(list, "orders")).toContain("Change stopped");
  const page = started.visit("/projects/shop/components/orders");
  await see(page, "Change stopped", "Not done: Connect orders to shop-queue");
});

it("names the version that runs, not the one that did not start", async () => {
  const started = atrium();
  started.deliver(await started.walk("live", goLive), {
    state: "failed",
    while: "starting",
    error: "No answer",
    stillRuns: true,
  });
  const root = started.visit("/projects/shop/components");
  await see(root, "storefront");
  expect(partOf(root, "storefront")).toContain("Livedelivery-dates");
});

it("tells everybody who sees it that it is partly read, and does not call its costs complete", async () => {
  const broken = {
    ...documents,
    ...filesOf({ "projects/blog/components/feed.yaml": { type: "robot" } }),
  };
  const root = atrium({ documents: broken }).visit("/projects/blog");
  await see(root, "Not everything of this project could be read", "At least €0 a month");
  expect(root.textContent).not.toContain("Nothing of it costs anything");
  expect(root.textContent).not.toContain("feed.yaml");
  find(root, "main a[href='/projects/blog/cost']").click();
  await see(root, "it can cost more");
  await see(atrium({ documents: broken }).visit("/projects"), "Mistake", "a month or more");
});

it("does not call a project empty when its only file has a mistake", async () => {
  const root = atrium({
    person: "ana",
    documents: {
      ...documents,
      ...filesOf({
        "projects/garden/project.yaml": { owner: "ana", privacy: "public", runs: "cloudflare" },
        "projects/garden/components/plants.yaml": { type: "robot" },
      }),
    },
  }).visit("/projects/garden");
  await see(root, "Not everything of this project could be read");
  expect(root.textContent).not.toContain("Nothing is in it yet");
});

it("marks an endpoint of a retired component as retired", async () => {
  const started = atrium();
  await started.walk("retire", { what: "storefront" });
  const root = started.visit("/projects/shop/components");
  await see(root, "Kept until");
  expect(partOf(root, "shop.example.com")).toContain("Retired");
});

it("gives each tab its own title", async () => {
  const root = atrium().visit("/projects/shop/cost");
  await see(root, "What it goes to");
  expect(document.title).toBe("Cost, shop, Atrium");
});

it("keeps showing a project whose retirement did not work", async () => {
  const started = atrium();
  const id = await started.walk("retire", { what: "project:shop" });
  started.deliver(id, { ...failed, error: "Refused" });
  const root = started.visit("/projects/shop");
  await see(root, "Change stopped", "shop went on running", "About €12 a month");
  expect(root.textContent).not.toContain("Nothing of it runs");
  expect(texts(root, "a").filter((text) => text === "Bring it back")).toHaveLength(1);
  press(root, "Cost");
  await see(root, "mailer", "€3", "so it does not count in your limit");
  expect(root.textContent).not.toContain("Nothing runs in it");
});

it("shows what the storage of a retired project still costs", async () => {
  const path = "projects/shop/resources/shop-db.yaml";
  const paid = filesOf({ [path]: { type: "database", runs: "google-cloud" } });
  const started = atrium({ documents: { ...documents, ...paid } });
  await started.walk("retire", { what: "project:shop" });
  const root = started.visit("/projects/shop/cost");
  await see(root, "€9 of €25", "only the storage it keeps still counts in your limit");
  expect(texts(sectionOf(root, "What it goes to"), "dt")).toEqual(["shop-db"]);
});

it("says how much of the limit is used already to who has no project now", async () => {
  const path = "projects/shop/resources/shop-db.yaml";
  const alone = Object.fromEntries(
    Object.entries(documents).filter(([one]) => !/^projects\/(?!shop\/)/.test(one)),
  );
  const paid = filesOf({ [path]: { type: "database", runs: "google-cloud" } });
  const started = atrium({ documents: { ...alone, ...paid } });
  await started.walk("retire", { what: "project:shop" });
  await see(started.visit("/projects"), "for up to €25 a month in all. You use €9 of it already.");
});

it("says that a project keeps retired storage, and what it goes on costing", async () => {
  const garden = filesOf({
    "projects/garden/project.yaml": {
      owner: "lea",
      members: {},
      privacy: "private",
      runs: "google-cloud",
    },
    "projects/garden/resources/garden-db.yaml": { type: "database", runs: "google-cloud" },
  });
  const started = atrium({ documents: { ...documents, ...garden } });
  await started.walk("retire", { what: "garden-db" });
  await see(started.visit("/"), "1 retired resource, about €9 a month");
  const root = started.visit("/projects/garden");
  await see(root, "1 retired resource", "About €9 a month", "Most goes to garden-db");
});

it("tells retired storage from what runs, and forgets it once its data is deleted", async () => {
  const day = "2000-01-01";
  const retired = { since: day, until: day, by: "lea" };
  const kept = { ...retired, until: "2099-12-31" };
  const shop = "projects/shop/resources";
  const paid = { type: "database", runs: "google-cloud" };
  const files = filesOf({
    [`${shop}/shop-db.yaml`]: { ...paid, retired: kept },
    [`${shop}/old-db.yaml`]: { ...paid, retired },
    [`${shop}/old-queue.yaml`]: { type: "queue", runs: "google-cloud", retired: kept },
  });
  const started = atrium({ documents: { ...documents, ...files } });
  const card = started.visit("/projects");
  await see(card, "components, 1 resource and 1 retired resource");
  const root = started.visit("/projects/shop/cost");
  await see(root, "What it goes to", "€9, until its data is deleted");
  expect(texts(sectionOf(root, "What it goes to"), "dd")).toContain("€3");
  expect(root.textContent).not.toContain("old-");
});

it("does not say what counts of a retired project that could not be read", async () => {
  const retired = { since: "2000-01-01", until: "2099-12-31", by: "lea" };
  const path = "projects/shop/project.yaml";
  const files = filesOf({
    [path]: { ...(documents[path] as { spec: object }).spec, retired },
    "projects/shop/resources/shop-db.yaml": { type: "database" },
  });
  const all = { documents: { ...documents, ...files } };
  const words =
    "is retired in Git, and Atrium cannot tell if what it could not read still counts in";
  await see(atrium(all).visit("/projects/shop/cost"), `shop ${words} your limit.`);
  const other = atrium({ ...all, person: "sam" }).visit("/projects/shop/cost");
  await see(other, `It ${words} the costs of lea.`);
});

it("does not speak of a limit for a retired project that keeps nothing paid", async () => {
  const started = atrium();
  await started.walk("retire", { what: "project:shop" });
  const root = started.visit("/projects/shop/cost");
  await see(root, "What it goes to", "€0 of €25");
  expect(root.textContent).not.toContain("still counts in your limit");
});

it("keeps what is not retired yet among the components", async () => {
  const started = atrium();
  started.deliver(await started.walk("retire", { what: "mailer" }), { state: "building" });
  const root = started.visit("/projects/shop/components");
  await see(root, "storefront");
  expect(partOf(sectionOf(root, "Components"), "mailer")).toContain("Changing");
  expect(root.textContent).not.toContain("Kept until");
});

it("marks the Changes when a waiting change is stopped", async () => {
  const root = atrium().visit("/projects/shop");
  await see(root, "3 changes wait");
  expect(tabs(root)).toContain("Changes, needs a look");
  const other = atrium().visit("/projects/blog");
  await see(other, "No change waits");
  expect(tabs(other)).toContain("Changes");
});
