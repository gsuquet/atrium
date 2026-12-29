import type { Run } from "@atrium/core";
import { flush } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { atrium, find, see, texts } from "./atrium.tsx";

const asked = (word = "") =>
  vi.mocked(fetch).mock.calls.filter(([address]) => `${address}`.includes(word)).length;

const hide = (hidden: boolean) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(hidden ? "hidden" : "visible");
  document.dispatchEvent(new Event("visibilitychange"));
  flush();
};

const refresh = () => dispatchEvent(new Event("online"));

const fakeTimeouts = () =>
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("leaves the page as it is when what it reads again is the same", async () => {
  const root = atrium().visit("/projects");
  await see(root, "shop", "blog");
  const link = find(root, "main a");
  link.focus();
  const before = asked();
  const isMadeAgain = vi.fn();
  const watched = new MutationObserver(isMadeAgain);
  watched.observe(find(root, "main"), { childList: true, subtree: true, characterData: true });
  refresh();
  await vi.waitFor(() => expect(asked()).toBe(before + 5));
  await new Promise((resolve) => setTimeout(resolve, 50));
  watched.disconnect();
  expect(isMadeAgain).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(link);
});

it("answers a press at once while it reads again slowly", async () => {
  const { visit, api } = atrium();
  const root = visit("/projects/shop");
  await see(root, "Components");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (address: string) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return api.request(address);
    }),
  );
  refresh();
  const tab = [...root.querySelectorAll<HTMLElement>("[role=tab]")].find((one) =>
    one.textContent.startsWith("Cost"),
  );
  tab?.click();
  await vi.waitFor(() => expect(tab?.getAttribute("aria-selected")).toBe("true"), 500);
});

it("shows the newest answer, also when an older one comes later", async () => {
  const { visit, api, walk } = atrium();
  const root = visit("/projects");
  await see(root, "shop", "blog");
  const old = await (await api.request("/api/v1/projects")).json();
  let answerOld = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn((address: string) =>
      address.endsWith("/projects")
        ? new Promise((resolve) => {
            answerOld = () => resolve(Response.json(old));
          })
        : api.request(address),
    ),
  );
  refresh();
  await walk("project", { name: "garden" });
  vi.stubGlobal(
    "fetch",
    vi.fn((address: string) => api.request(address)),
  );
  refresh();
  await see(root, "garden");
  answerOld();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(root.textContent).toContain("garden");
});

it("reads again now and then, to stay fresh", async () => {
  const root = atrium().visit("/projects");
  await see(root, "shop", "blog");
  refresh();
  fakeTimeouts();
  hide(true);
  hide(false);
  await new Promise((resolve) => setImmediate(resolve));
  const before = asked("/projects");
  await vi.advanceTimersByTimeAsync(20_000);
  expect(asked("/projects")).toBe(before);
  await vi.advanceTimersByTimeAsync(12_000);
  expect(asked("/projects")).toBe(before + 1);
});

it("asks nothing at all while it is hidden, and everything when it is back", async () => {
  const { visit, walk } = atrium({ checks: "wait" });
  const root = visit(`/changes/${await walk("project", { name: "garden" })}`);
  await see(root, "Saved in Git");
  hide(true);
  await new Promise((resolve) => setTimeout(resolve, 50));
  const before = asked();
  await new Promise((resolve) => setTimeout(resolve, 1700));
  expect(asked()).toBe(before);
  hide(false);
  await vi.waitFor(() => expect(asked()).toBe(before + 6));
});

it("looks again at a change that is over when the tab is back", async () => {
  const { visit, walk } = atrium();
  const root = visit(`/changes/${await walk("live", { what: "storefront", version: "c4" })}`);
  await see(root, "Go back to delivery-dates");
  await walk("back", { what: "storefront", version: "c3" });
  hide(true);
  hide(false);
  await vi.waitFor(() => expect(root.textContent).not.toContain("Go back to delivery-dates"));
});

it("keeps the focus on the same thing when its row is made again", async () => {
  const { visit, walk, finishChecks } = atrium({ checks: "wait" });
  const id = await walk("project", { name: "garden" });
  const root = visit("/activity");
  const link = `main a[href="/changes/${id}"]`;
  await vi.waitFor(() => find(root, link));
  const before = find(root, link);
  before.focus();
  finishChecks(id);
  refresh();
  await vi.waitFor(() => expect(before.isConnected).toBe(false));
  await vi.waitFor(() => expect(document.activeElement).toBe(find(root, link)));
});

it("puts the focus on the title when the row is gone, but not when the person left it", async () => {
  const { visit, api, walk } = atrium();
  const id = await walk("project", { name: "garden" });
  const root = visit("/activity");
  const link = `main a[href="/changes/${id}"]`;
  const without = (gone: boolean) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (address: string) => {
        const answer = await api.request(address);
        if (!gone || !address.endsWith("/changes")) return answer;
        const runs: Run[] = await answer.json();
        return Response.json(runs.filter((run) => run.id !== id));
      }),
    );
  const isGone = () => vi.waitFor(() => expect(texts(root, link)).toEqual([]));
  await vi.waitFor(() => find(root, link));
  find(root, link).focus();
  without(true);
  refresh();
  await isGone();
  await vi.waitFor(() => expect(document.activeElement).toBe(find(root, "h1")));
  without(false);
  refresh();
  await vi.waitFor(() => find(root, link));
  find(root, link).focus();
  find(root, link).blur();
  await new Promise((resolve) => setTimeout(resolve, 5));
  without(true);
  refresh();
  await isGone();
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(document.activeElement).toBe(document.body);
});

it("stops waiting for an answer that never comes", async () => {
  const limits: number[] = [];
  vi.spyOn(AbortSignal, "timeout").mockImplementation((limit) => {
    limits.push(limit);
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 20);
    return abort.signal;
  });
  const { visit } = atrium();
  const root = visit("/projects");
  vi.mocked(fetch).mockImplementation(
    (_, init) =>
      new Promise((_resolve, reject) =>
        init?.signal?.addEventListener("abort", () => reject(new Error("Too late"))),
      ),
  );
  refresh();
  await see(root, "This is how it was at");
  expect(new Set(limits)).toEqual(new Set([15_000]));
});

it("asks less and less while a change does not move, and often again when it does", async () => {
  const { visit, walk, finishChecks, deliver } = atrium({ checks: "wait" });
  const id = await walk("project", { name: "garden" });
  deliver(id, { state: "building" });
  fakeTimeouts();
  const root = visit("/projects");
  await vi.waitFor(() => find(root, ".bell"));
  const start = asked("/changes");
  const inTime = async (time: number) => {
    const before = asked("/changes");
    await vi.advanceTimersByTimeAsync(time);
    return asked("/changes") - before;
  };
  await inTime(1600);
  expect(asked("/changes")).toBe(start + 1);
  expect(await inTime(10_000)).toBeLessThanOrEqual(4);
  await inTime(120_000);
  const slow = await inTime(60_000);
  expect(slow).toBeGreaterThanOrEqual(1);
  expect(slow).toBeLessThanOrEqual(3);
  finishChecks(id);
  refresh();
  await inTime(50);
  expect(await inTime(5000)).toBeGreaterThanOrEqual(2);
});

it("does not go back to checking when an older answer comes late", async () => {
  const { visit, api, walk, finishChecks } = atrium({ checks: "wait" });
  const id = await walk("project", { name: "garden" });
  const root = visit(`/changes/${id}`);
  await see(root, "Checking");
  const old = await (await api.request(`/api/v1/changes/${id}`)).json();
  let answerOld: (() => void) | undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn((address: string) =>
      address.endsWith(`/changes/${id}`) && !answerOld
        ? new Promise((resolve) => {
            answerOld = () => resolve(Response.json(old));
          })
        : api.request(address),
    ),
  );
  hide(true);
  hide(false);
  finishChecks(id);
  hide(true);
  hide(false);
  await see(root, "Done. garden is ready");
  answerOld?.();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(find(root, "main").textContent).not.toContain("Checking");
});
