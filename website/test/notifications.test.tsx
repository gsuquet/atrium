import { filesOf, prepare, press as pressPath } from "@atrium/core";
import { flush } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { atrium, find, isAt, press, pressable, refresh, see, texts } from "./atrium.tsx";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

afterEach(() => vi.useRealTimers());

const failed = {
  state: "failed",
  while: "starting",
  error: "It did not start",
  stillRuns: true,
} as const;

async function openPanel(root: HTMLElement) {
  await vi.waitFor(() => find(root, ".bell"));
  find(root, ".bell").click();
  flush();
  return find(root, "dialog");
}

it("says when nothing needs you", async () => {
  const panel = await openPanel(atrium({ person: "ana" }).visit("/projects"));
  await see(panel, "Nothing needs you", "You are told here when something does.");
});

it("groups what needs you, your results and what can wait", async () => {
  const { walk, deliver, visit } = atrium();
  await walk("project", { name: "garden" });
  deliver(await walk("live", { what: "storefront", version: "c4" }), failed);
  const panel = await openPanel(visit("/projects"));
  await see(panel, "Needs you (1)", "It did not start.", "Your results (1)", "garden");
  expect(panel.textContent).not.toContain("For later");
});

it("says what you can still bring back, for later", async () => {
  const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const fast = {
    type: "cache",
    runs: "cloudflare",
    retired: { since: day(-27), until: day(3), by: "lea" },
  };
  const panel = await openPanel(
    atrium({
      documents: { ...documents, ...filesOf({ "projects/shop/resources/fast.yaml": fast }) },
    }).visit("/projects"),
  );
  await see(panel, "For later (1)", "You can bring fast back until", "Nothing needs you");
  press(panel, "Bring it back");
  await vi.waitFor(() => expect(location.pathname).toBe("/paths/bring"));
});

it("closes when you follow a link", async () => {
  const { walk, visit } = atrium();
  const run = await walk("project", { name: "garden" });
  const root = visit("/projects");
  const panel = await openPanel(root);
  press(panel, "See it");
  await isAt(`/changes/${run}`);
  await vi.waitFor(() => expect(find<HTMLDialogElement>(root, "dialog").open).toBe(false));
});

it("mutes the results of a project, and shows them again", async () => {
  const { walk, deliver, visit } = atrium();
  await walk("component", {
    project: "shop",
    what: "web-app",
    name: "gifts",
    source: "code.example.com/lea/gifts",
  });
  deliver(await walk("live", { what: "storefront", version: "c4" }), failed);
  const panel = await openPanel(visit("/projects"));
  await see(panel, "Your results (1)");
  press(find(panel, "section:last-of-type"), "More");
  press(panel, "Mute the results of shop");
  await see(panel, "Muted", "What needs you still shows");
  await vi.waitFor(() => expect(panel.textContent).not.toContain("Your results"));
  expect(panel.textContent).toContain("Needs you (1)");
  expect(panel.contains(document.activeElement)).toBe(true);
  press(panel, "Show the results of shop again");
  await see(panel, "Your results (1)");
  expect(panel.textContent).not.toContain("Muted");
});

it("tells you when your change is done while you are somewhere else", async () => {
  const { walk, finishChecks, visit } = atrium({ checks: "wait" });
  const run = await walk("project", { name: "garden" });
  const root = visit("/projects");
  await vi.waitFor(() => find(root, ".bell"));
  finishChecks(run);
  refresh();
  await vi.waitFor(() => find(root, ".result-message > div"));
  expect(find(root, ".result-message").textContent).toContain("garden");
  expect(pressable(find(root, ".result-message"), "See it").getAttribute("href")).toBe(
    `/changes/${run}`,
  );
  press(find(root, ".result-message"), "Close");
  expect(texts(root, ".result-message > div")).toEqual([]);
});

it("does not tell what you look at, what was over before, or what others did", async () => {
  const { walk, finishChecks, visit } = atrium({ checks: "wait" });
  const over = await walk("project", { name: "garden" });
  finishChecks(over);
  const mine = await walk("project", { name: "kitchen" });
  const root = visit(`/changes/${mine}`);
  await vi.waitFor(() => find(root, ".bell"));
  finishChecks(mine);
  refresh();
  await vi.waitFor(() => expect(find(root, ".bell").getAttribute("aria-label")).toContain("new"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(texts(root, ".result-message > div")).toEqual([]);
});

it("does not tell that a change is done when a later one of yours replaced it", async () => {
  const { walk, deliver, visit } = atrium();
  const first = await walk("live", { what: "storefront", version: "c4" });
  deliver(first, { state: "building" });
  const root = visit("/projects");
  await vi.waitFor(() => find(root, ".bell"));
  const at = new Date().toISOString();
  deliver(await walk("back", { what: "storefront", version: "c3" }), { state: "works", at });
  deliver(first, { state: "works", at });
  refresh();
  await vi.waitFor(() => expect(find(root, ".bell").getAttribute("aria-label")).toContain("new"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(texts(root, ".result-message > div")).toEqual([]);
});

it("does not tell the end of a change of somebody else", async () => {
  const { adapters, finishChecks, visit } = atrium({ checks: "wait" });
  const asked = {
    who: { name: "sam", agent: false },
    path: "live",
    answers: { what: "storefront", version: "c4" },
    now: new Date().toISOString(),
  } as const;
  const preparation = await prepare(adapters, asked);
  if (preparation.state !== "ready") throw new Error("Sam can put it live");
  const answer = await pressPath(adapters, { ...asked, seen: preparation.seen });
  if (answer.outcome !== "saved") throw new Error("It is saved");
  const root = visit("/projects");
  await vi.waitFor(() => find(root, ".bell"));
  finishChecks(answer.run);
  refresh();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(texts(root, ".result-message > div")).toEqual([]);
});

it("takes the message away after 10 seconds, but not while you are on it", async () => {
  const { walk, finishChecks, visit } = atrium({ checks: "wait" });
  const run = await walk("project", { name: "garden" });
  const root = visit("/projects");
  await vi.waitFor(() => find(root, ".bell"));
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"], shouldAdvanceTime: true });
  finishChecks(run);
  refresh();
  await vi.waitFor(() => find(root, ".result-message > div"));
  pressable(find(root, ".result-message"), "See it").focus();
  flush();
  await vi.advanceTimersByTimeAsync(11_000);
  expect(texts(root, ".result-message > div")).toHaveLength(1);
  (document.activeElement as HTMLElement).blur();
  flush();
  await vi.advanceTimersByTimeAsync(11_000);
  expect(texts(root, ".result-message > div")).toEqual([]);
});

it("keeps the message while the mouse is on it", async () => {
  const { walk, finishChecks, visit } = atrium({ checks: "wait" });
  const run = await walk("project", { name: "garden" });
  const root = visit("/projects");
  await vi.waitFor(() => find(root, ".bell"));
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"], shouldAdvanceTime: true });
  finishChecks(run);
  refresh();
  await vi.waitFor(() => find(root, ".result-message > div"));
  const matches = Element.prototype.matches;
  const mouse = vi.spyOn(Element.prototype, "matches").mockImplementation(function (
    this: Element,
    selector,
  ) {
    return selector.includes(":hover") || matches.call(this, selector);
  });
  await vi.advanceTimersByTimeAsync(11_000);
  expect(texts(root, ".result-message > div")).toHaveLength(1);
  mouse.mockRestore();
  await vi.advanceTimersByTimeAsync(11_000);
  expect(texts(root, ".result-message > div")).toEqual([]);
});

it("does not tell the end of a change of a muted project", async () => {
  const { walk, finishChecks, visit } = atrium({ checks: "wait" });
  localStorage.setItem("atrium-muted", JSON.stringify(["garden"]));
  localStorage.setItem("atrium-person", '"lea"');
  const muted = await walk("project", { name: "garden" });
  const root = visit("/projects");
  await vi.waitFor(() => find(root, ".bell"));
  finishChecks(muted);
  refresh();
  await see(find(root, "main"), "garden");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(texts(root, ".result-message > div")).toEqual([]);
});

it("remembers which notices you saw", async () => {
  const { walk, visit } = atrium();
  await walk("project", { name: "garden" });
  const label = (root: HTMLElement) => find(root, ".bell").getAttribute("aria-label");
  const root = visit("/projects");
  const panel = await openPanel(root);
  expect(label(root)).toContain("something new");
  await see(panel, "garden");
  press(panel, "Close");
  expect(label(root)).not.toContain("something new");
  const later = visit("/projects");
  await vi.waitFor(() => find(later, ".bell"));
  expect(label(later)).not.toContain("something new");
});

it("tells two results one after the other", async () => {
  const { walk, finishChecks, visit } = atrium({ checks: "wait" });
  const first = await walk("project", { name: "garden" });
  const second = await walk("component", {
    project: "shop",
    what: "web-app",
    name: "gifts",
    source: "code.example.com/lea/gifts",
  });
  const root = visit("/projects");
  await vi.waitFor(() => find(root, ".bell"));
  finishChecks(first);
  finishChecks(second);
  refresh();
  const message = find(root, ".result-message");
  await vi.waitFor(() => find(message, ":scope > div"));
  const told = [message.textContent];
  press(message, "Close");
  told.push(message.textContent);
  expect(told.filter((words) => words.includes("garden"))).toHaveLength(1);
  expect(told.filter((words) => words.includes("gifts"))).toHaveLength(1);
  press(message, "Close");
  expect(message.textContent).toBe("");
});

it("leaves the message of a lost press until you close it", async () => {
  const { visit, api } = atrium();
  const root = visit("/paths/project?name=garden#check");
  await vi.waitFor(() => pressable(root, "Start it"));
  vi.mocked(fetch).mockImplementation(async (address, init) => {
    if (`${address}`.endsWith("/press")) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      throw new Error("Lost");
    }
    return api.request(`${address}`, init);
  });
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"], shouldAdvanceTime: true });
  press(root, "Start it");
  press(root, "Projects");
  const message = find(root, ".result-message");
  await see(message, "It may be saved already");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(message.textContent).toContain("It may be saved already");
  press(message, "Close");
  expect(message.textContent).toBe("");
});
