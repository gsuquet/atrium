import { expect, it } from "vitest";
import { bell, type Notice, noticeOf, phone, type Settings } from "./notices.ts";
import type { Run } from "./run.ts";

const run = {
  id: "1",
  path: "live",
  project: "shop",
  summary: "Put gift-cards live on storefront",
  by: "lea",
  at: "2026-12-29T12:00:00Z",
  steps: [],
};
const done: Run = {
  ...run,
  state: "done",
  done: { title: "gift-cards is live on storefront", rows: [] },
  undo: { never: "Nothing was live before" },
};
const stopped = (by: "check" | "git" | "delivery"): Run => ({
  ...run,
  state: "stopped",
  stopped: { by, why: "No answer", stays: "Live still runs delivery-dates" },
});

const notice = (level: Notice["level"], more: Partial<Notice> = {}): Notice => ({
  level,
  cause: level,
  project: "shop",
  title: level,
  text: "",
  button: "Open it",
  stopsLive: false,
  ...more,
});
const day: Settings = { muted: [], hour: 12, daily: false };

it("tells the result to who started it, and to nobody else", () => {
  expect(noticeOf(done, "lea")).toMatchObject({
    level: "your-results",
    title: "gift-cards is live on storefront",
  });
  expect(noticeOf(done, "sam")).toBeUndefined();
  expect(noticeOf({ ...run, state: "running" }, "lea")).toBeUndefined();
});

it("needs you when something could not go live, not when a check fails on your change", () => {
  expect(noticeOf(stopped("delivery"), "lea")).toMatchObject({
    level: "needs-you",
    title: "Put gift-cards live on storefront: it stopped",
    text: "No answer. Live still runs delivery-dates.",
    button: "Try again",
  });
  expect(noticeOf(stopped("git"), "lea")).toMatchObject({
    level: "needs-you",
    button: "Try again",
  });
  expect(noticeOf(stopped("check"), "lea")).toMatchObject({
    level: "your-results",
    button: "Look at it",
  });
});

it("puts one line for one cause, the most urgent first, and counts only what needs you", () => {
  const { lines, count } = bell(
    [
      notice("later", { title: "news" }),
      notice("your-results", { cause: "cluster", title: "one" }),
      notice("needs-you", { cause: "cluster", title: "two" }),
      notice("needs-you", { cause: "cluster", title: "three" }),
      notice("your-results"),
    ],
    [],
  );
  expect(lines.map(({ title }) => title)).toEqual(["two", "your-results", "news"]);
  expect(count).toBe(1);
});

it("keeps what needs you in the bell when its project is muted, and leaves out the rest", () => {
  const all = [notice("needs-you"), notice("your-results"), notice("later", { project: "blog" })];
  expect(bell(all, ["shop"]).lines.map(({ level }) => level)).toEqual(["needs-you", "later"]);
});

it.each([
  ["needs-you", {}, { leftPage: false }, "now"],
  ["needs-you", { muted: ["shop"] }, { leftPage: true }, "never"],
  ["needs-you", { hour: 22 }, { leftPage: true }, "never"],
  ["needs-you", { hour: 6 }, { leftPage: true }, "never"],
  ["needs-you", { hour: 7 }, { leftPage: true }, "now"],
  ["your-results", {}, { leftPage: false }, "never"],
  ["your-results", {}, { leftPage: true }, "now"],
  ["your-results", { hour: 23 }, { leftPage: true }, "never"],
  ["your-results", { muted: ["shop"] }, { leftPage: true }, "never"],
  ["later", {}, { leftPage: true }, "never"],
  ["later", { daily: true }, { leftPage: false }, "once a day"],
  ["later", { daily: true, muted: ["shop"] }, { leftPage: false }, "never"],
] as const)("reaches the phone: %s, %o, %o, %s", (level, settings, { leftPage }, when) => {
  expect(phone(notice(level), { ...day, ...settings }, leftPage)).toBe(when);
});

it("comes through at night only for something on Live that stops, unless it is muted", () => {
  const stop = notice("needs-you", { stopsLive: true });
  expect(phone(stop, { ...day, hour: 3 }, true)).toBe("now");
  expect(phone(stop, { ...day, hour: 3, muted: ["shop"] }, true)).toBe("never");
});
