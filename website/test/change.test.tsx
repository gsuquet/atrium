import { prepare, press as pressAs } from "@atrium/core";
import { flush } from "solid-js";
import { expect, it, vi } from "vitest";
import { atrium, find, isAt, press, pressable, see } from "./atrium.tsx";

const reads = () =>
  vi.mocked(fetch).mock.calls.filter(([address]) => address === "/api/v1/changes/1").length;

const at = (root: HTMLElement) => find(root, ".path-steps [aria-current]").textContent;

const hide = (hidden: boolean) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(hidden ? "hidden" : "visible");
  document.dispatchEvent(new Event("visibilitychange"));
  flush();
};

const slow = { timeout: 4500 };

const hears = (root: HTMLElement, words: string) =>
  vi.waitFor(() => expect(find(root, "main [role=status]").textContent).toBe(words), slow);

it("puts a preview live, then goes back", async () => {
  const { visit, walk } = atrium();
  await walk("live", { what: "storefront", version: "c4" });
  const root = visit("/changes/1");
  await see(root, "gift-cards is live on storefront", "By you, just now", "Open shop");
  expect(at(root)).toBe("Done");
  press(root, "Go back to delivery-dates");
  await see(root, "Take storefront back to delivery-dates", "What changes");
  press(root, "Go back");
  await isAt("/changes/2");
  await see(root, "storefront is back on delivery-dates");
});

it("follows a change until it ends, says so once, and then stops asking", async () => {
  const { visit, walk, finishChecks } = atrium({ checks: "wait" });
  const id = await walk("project", { name: "garden" });
  const root = visit(`/changes/${id}`);
  await see(root, "Saved in Git", "Now", "Not started yet", "It goes on when you leave this page.");
  expect(at(root)).toBe("Follow");
  expect(() => pressable(root, "Open garden")).toThrow();
  finishChecks(id);
  await hears(root, "Done. garden is ready.");
  await vi.waitFor(() =>
    expect(pressable(root, "Open garden").getAttribute("href")).toBe("/projects/garden"),
  );
  const before = reads();
  await new Promise((resolve) => setTimeout(resolve, 1700));
  expect(reads()).toBe(before);
});

it("asks nothing while it is hidden, and looks again when it is back", async () => {
  const { visit, walk } = atrium({ checks: "wait" });
  const root = visit(`/changes/${await walk("project", { name: "garden" })}`);
  await see(root, "Saved in Git");
  hide(true);
  const before = reads();
  await new Promise((resolve) => setTimeout(resolve, 1700));
  expect(reads()).toBe(before);
  hide(false);
  await vi.waitFor(() => expect(reads()).toBe(before + 1));
  vi.restoreAllMocks();
});

it("goes on after the connection was lost", async () => {
  const { visit, walk, finishChecks, connection } = atrium({ checks: "wait" });
  const id = await walk("project", { name: "garden" });
  const root = visit(`/changes/${id}`);
  await see(root, "Saved in Git");
  connection.works = false;
  await see(root, "Saved in Git");
  const before = reads();
  await vi.waitFor(() => expect(reads()).toBeGreaterThan(before), slow);
  expect(find(root, "h1").textContent).toBe("Start a project called garden");
  connection.works = true;
  finishChecks(id);
  await hears(root, "Done. garden is ready.");
});

it("tries again after a check that stopped it", async () => {
  const { visit, walk, finishChecks } = atrium({ checks: "wait" });
  finishChecks(await walk("project", { name: "garden" }), "names");
  const root = visit("/changes/1");
  await see(root, "Stopped", "The check “names” failed", "Nothing of garden started.");
  expect(at(root)).toBe("Follow");
  press(root, "Try again");
  await see(root, "What changes", "The name is free");
  press(root, "Start it");
  await isAt("/changes/2");
});

it("offers the way back when what was saved does not work", async () => {
  const { visit, walk, deliver } = atrium();
  deliver(await walk("live", { version: "c4" }), {
    state: "failed",
    while: "starting",
    error: "No answer after 60 s",
    stillRuns: true,
  });
  const root = visit("/changes/1");
  await see(
    root,
    "It did not work",
    "“No answer after 60 s”",
    "It is saved in Git",
    "Went on running",
  );
  expect(() => pressable(root, "Try again")).toThrow();
  press(root, "Go back to delivery-dates");
  await see(root, "Take storefront back to delivery-dates", "What changes");
});

it("shows a change of somebody else to who may only look, and offers nothing", async () => {
  const { visit, adapters } = atrium();
  const sam = {
    who: { name: "sam", agent: false },
    path: "endpoint",
    answers: { what: "site", who: "internet", name: "notes.example.com" },
    now: "2026-12-01T12:00:00Z",
  } as const;
  const preparation = await prepare(adapters, sam);
  if (preparation.state !== "ready") throw new Error("It is not ready");
  await pressAs(adapters, { ...sam, seen: preparation.seen, typed: "notes.example.com" });
  const root = visit("/changes/1");
  await see(
    root,
    "notes.example.com is open",
    "By sam, 1 Dec",
    "Only people who may change blog can undo it.",
  );
  expect(() => pressable(root, "Close it again")).toThrow();
});

it("leads to the first component of a new project", async () => {
  const { visit, walk } = atrium({ person: "ana" });
  await walk("project", { name: "garden" });
  const root = visit("/changes/1");
  await see(root, "Where next", "Add a component");
  find(root, 'a[href="/paths/component?project=garden"]').click();
  await isAt("/paths/component?project=garden");
});

it("says so when there is no such change", async () => {
  await see(atrium().visit("/changes/99"), "Nothing here", "This change does not exist");
});

it("leads from a new component to its page and to an endpoint for it", async () => {
  const { visit, walk } = atrium();
  const source = "code.example.com/lea/window";
  await walk("component", { project: "shop", what: "web-app", name: "window", source });
  const root = visit("/changes/1");
  await see(root, "Where next", "Look at window");
  const links = [...root.querySelectorAll("a.row")].map((link) => link.getAttribute("href"));
  expect(links).toEqual(["/projects/shop/components/window", "/paths/endpoint?what=window"]);
});

it("offers no endpoint for a new component that nobody can call", async () => {
  const { visit, walk } = atrium();
  const source = "code.example.com/lea/cleaner";
  await walk("component", { project: "shop", what: "background-job", name: "cleaner", source });
  const root = visit("/changes/1");
  await see(root, "Look at cleaner");
  expect(root.querySelector('a[href^="/paths/endpoint"]')).toBeNull();
});

it("does not say that something new still runs", async () => {
  const { visit, walk, deliver } = atrium();
  deliver(await walk("project", { name: "garden" }), {
    state: "failed",
    while: "starting",
    error: "No answer",
    stillRuns: true,
  });
  const root = visit("/changes/1");
  await see(root, "It did not work", "“No answer”");
  expect(root.textContent).not.toContain("What ran before");
});

it("does not say that an older version still runs, long after", async () => {
  const { visit, walk, finishChecks } = atrium({ checks: "wait" });
  finishChecks(await walk("live", { what: "storefront", version: "c4" }), "Tests");
  finishChecks(await walk("live", { what: "storefront", version: "c4" }));
  const root = visit("/changes/1");
  await see(root, "Live went on running delivery-dates.");
  expect(root.textContent).not.toContain("still runs");
});

it("offers no next path that is not possible now", async () => {
  const { visit, walk, adapters } = atrium({ person: "ana" });
  await walk("project", { name: "garden" });
  const { read } = adapters.code;
  adapters.code.read = async () => {
    const found = await read();
    const broken = new Map(found.documents).set("projects/garden/components/x.yaml", {
      type: "robot",
    });
    return { ...found, documents: broken };
  };
  const root = visit("/changes/1");
  await see(root, "garden is ready", "Open garden");
  expect(root.querySelector('a[href^="/paths/component"]')).toBeNull();
});
