import { filesOf } from "@atrium/core";
import { expect, it, vi } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { atrium, find, isAt, press, pressable, see, texts } from "./atrium.tsx";

const goLive = { what: "storefront", version: "c4" };

const cardOf = (root: HTMLElement, name: string) => {
  const card = [...root.querySelectorAll("article")].find(
    (one) => find(one, "h2").textContent === name,
  );
  if (!card) throw new Error(`No card of ${name}`);
  return card;
};

it("shows each project I may look at, with what is true of it", async () => {
  const root = atrium().visit("/projects");
  await see(root, "shop", "blog");
  expect(texts(root, "article h2")).toEqual(["blog", "shop"]);
  const shop = cardOf(root, "shop").textContent;
  for (const words of [
    "You own it",
    "3components and 2 resources",
    "€12",
    "Cloudflare",
    "Public",
  ]) {
    expect(shop).toContain(words);
  }
  expect(cardOf(root, "blog").textContent).toContain("sam owns it, and you may look");
  expect(root.textContent).not.toContain("Works");
  press(root, "shop");
  await isAt("/projects/shop");
});

it("says when a change of a project is on its way, and when it stopped", async () => {
  const started = atrium({ checks: "wait" });
  const id = await started.walk("live", goLive);
  const root = started.visit("/projects");
  await see(root, "Changing", "Put gift-cards live on storefront");
  started.finishChecks(id, "test");
  dispatchEvent(new Event("online"));
  await see(root, "Change stopped");
  expect(cardOf(root, "blog").textContent).not.toContain("Change");
});

it("names a file with a mistake, also when it hides the whole project", async () => {
  const started = atrium({
    documents: {
      ...documents,
      ...filesOf({
        "projects/shop/components/orders.yaml": { type: "webapp" },
        "projects/garden/project.yaml": {
          owner: "lea",
          members: {},
          privacy: "open",
          runs: "home",
        },
      }),
    },
  });
  const root = started.visit("/projects");
  await see(root, "garden", "projects/garden/project.yaml");
  expect(cardOf(root, "shop").textContent).toContain("1 file has a mistake");
  expect(texts(root, "article h2")).not.toContain("garden");
  press(root, "garden");
  await isAt("/projects/garden");
  await see(root, "projects/garden/project.yaml", "Correct it in Git");
});

it("leads to Start a project", async () => {
  const root = atrium().visit("/projects");
  await see(root, "shop");
  press(root, "Start a project");
  await isAt("/paths/project");
});

it("leads who has nothing to a first project", async () => {
  const root = atrium({ person: "ana" }).visit("/projects");
  await see(root, "You have no project yet");
  expect(root.textContent).not.toContain("Retired");
  press(root, "Start a project");
  await isAt("/paths/project");
});

it("keeps what is retired apart, and leads to bringing it back", async () => {
  const started = atrium();
  await started.walk("retire", { what: "project:shop" });
  const root = started.visit("/projects");
  await see(root, "Retired (1)");
  expect(texts(root, "article h2")).toEqual(["blog"]);
  const fold = find<HTMLDetailsElement>(root, "details");
  expect(fold.open).toBe(false);
  find(fold, "summary").click();
  expect(fold.open).toBe(true);
  expect(fold.textContent).toContain("You can bring it back until");
  press(root, "Bring shop back");
  await isAt("/paths/bring?what=project%3Ashop");
});

it("does not offer what cannot come back, or is not mine", async () => {
  const retired = { since: "2026-01-01", until: "2026-01-31", by: "lea" };
  const later = { since: "2026-01-01", until: "2999-01-31", by: "sam" };
  const root = atrium({
    documents: {
      ...documents,
      ...filesOf({
        "projects/shop/project.yaml": {
          owner: "lea",
          members: {},
          privacy: "public",
          runs: "cloudflare",
          retired,
        },
        "projects/blog/project.yaml": {
          owner: "sam",
          members: { lea: "look" },
          privacy: "public",
          runs: "cloudflare",
          retired: later,
        },
      }),
    },
  }).visit("/projects");
  await see(root, "Retired (2)", "It was kept until 31 January 2026", "sam can bring it back");
  expect(() => pressable(root, "Bring shop back")).toThrow();
  expect(() => pressable(root, "Bring blog back")).toThrow();
  await vi.waitFor(() => expect(root.textContent).toContain("You have no project"));
});

it("keeps a project among the cards until it is retired", async () => {
  const started = atrium();
  const id = await started.walk("retire", { what: "project:shop" });
  for (const [progress, status] of [
    [{ state: "building" }, "Changing"],
    [{ state: "failed", while: "starting", error: "Refused", stillRuns: true }, "Change stopped"],
  ] as const) {
    started.deliver(id, progress);
    const root = started.visit("/projects");
    await see(root, status);
    expect(cardOf(root, "shop").textContent).toContain("€12");
    expect(root.textContent).not.toContain("Retired (");
  }
});
