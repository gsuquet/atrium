import { describe, expect, it } from "vitest";
import { documents, shop } from "./example.test-support.ts";
import { change, noAnswer, tools } from "./example-tools.test-support.ts";
import type { Run } from "./follow.ts";
import { bell, type Notice, noticeOf, notices, phone, type Settings } from "./notices.ts";
import type { Pressed } from "./ports.ts";

const run = {
  id: "1",
  path: "live",
  project: "shop",
  things: ["storefront"],
  summary: "Put gift-cards live on storefront",
  by: "lea",
  at: "2026-12-29T12:00:00Z",
  steps: [],
};
const done: Run = {
  ...run,
  state: "done",
  finishedAt: run.at,
  done: { title: "gift-cards is live on storefront", rows: [] },
  undo: { never: "Nothing was live before" },
};
const stopped = (by: "check" | "git" | "delivery"): Run => ({
  ...run,
  state: "stopped",
  stopped: {
    by,
    why: "No answer",
    stillRuns: by !== "delivery",
    stays: "Live still runs delivery-dates",
  },
});

const notice = (level: Notice["level"], more: Partial<Notice> = {}): Notice => ({
  level,
  cause: level,
  project: "shop",
  title: level,
  text: "",
  button: "See it",
  stopsLive: false,
  ...more,
});
const day: Settings = { muted: [], hour: 12, daily: false };

it("tells the result once there is one", () => {
  expect(noticeOf(done)).toMatchObject({
    level: "your-results",
    title: "gift-cards is live on storefront",
    button: "See it",
  });
  expect(noticeOf({ ...run, state: "running" })).toBeUndefined();
});

it("needs you when something could not go live, not when a check fails on your change", () => {
  expect(noticeOf(stopped("delivery"))).toMatchObject({
    level: "needs-you",
    stopsLive: true,
    title: "Not done: Put gift-cards live on storefront",
    text: "No answer. Live still runs delivery-dates.",
    button: "Look at it",
  });
  expect(noticeOf(stopped("git"))).toMatchObject({ level: "needs-you", button: "Try again" });
  expect(noticeOf(stopped("check"))).toMatchObject({ level: "your-results", button: "Look at it" });
});

describe("what a person is told", () => {
  const asked = {
    who: { name: "lea", agent: false },
    now: "2026-12-29T12:00:00Z",
    last: 50,
  };
  const moved = { state: "stopped", because: "moved" } as const;
  const merged = { state: "merged", at: asked.now, revision: "r2" } as const;
  const told = async (given: Parameters<typeof tools>[0]) => {
    const found = await notices(tools(given).adapters, asked);
    if (!Array.isArray(found)) throw new Error(found.title);
    return found.map(({ level, title }) => [level, title]);
  };

  it("is what became of their own changes", async () => {
    expect(await told({ changes: [change(moved)] })).toEqual([
      ["needs-you", "Not done: Retire storefront"],
    ]);
    expect(await told({ changes: [change(moved, { by: "sam" })] })).toEqual([]);
  });

  it("forgets a failure once they tried again", async () => {
    const works = { 2: { state: "works", at: asked.now } } as const;
    const changes = [change(merged, {}, "2"), change(moved)];
    expect(await told({ changes, progress: works })).toEqual([
      ["your-results", "storefront is retired"],
    ]);
    expect(await told({ changes })).toEqual([]);
  });

  const story = async (...runs: [state: "works" | "failed", Partial<Pressed>][]) => {
    const failed = { state: "failed", while: "building", error: "No", stillRuns: true } as const;
    const changes = runs.map(([, more], at) => change(merged, more, String(at)));
    const progress = Object.fromEntries(
      runs.map(([state], at) => [at, state === "works" ? { state, at: asked.now } : failed]),
    );
    return (await told({ changes, progress })).map(([level]) => level);
  };
  const live = {
    path: "live",
    things: ["repository"],
    summary: "Put gift-cards live on storefront",
  };

  it("forgets a failure once the same thing works, by any path and by anyone", async () => {
    expect(await story(["failed", live])).toEqual(["needs-you"]);
    expect(await story(["works", { ...live, path: "back", by: "sam" }], ["failed", live])).toEqual(
      [],
    );
    expect(await story(["failed", { ...live, path: "back", by: "sam" }], ["failed", live])).toEqual(
      ["needs-you"],
    );
    expect(await story(["works", { ...live, things: ["orders"] }], ["failed", live])).toEqual([
      "your-results",
      "needs-you",
    ]);
  });

  it("still tells that something was not retired when a new version works", async () => {
    expect(await story(["works", live], ["failed", {}])).toEqual(["your-results", "needs-you"]);
    expect(
      await story(
        ["works", { things: ["project:shop", "live:storefront", "live:admin"] }],
        ["failed", live],
      ),
    ).toEqual(["your-results"]);
  });

  it("tells of no component that was added once it is retired, whatever was kept", async () => {
    const adds = {
      path: "component",
      things: ["storefront", "live:storefront", "shop-db"],
      summary: "Add storefront",
    };
    const ends = { things: ["storefront", "live:storefront"] };
    expect(await story(["works", ends], ["works", adds])).toEqual(["your-results"]);
    expect(await story(["works", ends], ["failed", adds])).toEqual(["your-results"]);
    expect(await story(["failed", ends], ["works", adds])).toEqual(["needs-you", "your-results"]);
  });

  it("does not forget a broken Live because the way back failed its check", async () => {
    const back = { ...live, path: "back", summary: "Take storefront back" };
    const failed = { state: "failed", while: "starting", error: "No", stillRuns: false } as const;
    const check = { state: "stopped", because: "check", check: "types" } as const;
    const changes = [change(check, back, "2"), change(merged, live, "1")];
    const { adapters } = tools({ changes, progress: { 1: failed } });
    const found = await notices(adapters, asked);
    if (!Array.isArray(found)) throw new Error(found.title);
    expect(found.map(({ run, stopsLive }) => [run, stopsLive])).toEqual([
      ["2", false],
      ["1", true],
    ]);
  });

  it("does not forget a failure because of another component of the same repository", async () => {
    const sibling = { things: ["admin", "live:admin"], path: "retire", summary: "Retire admin" };
    expect(await story(["works", sibling], ["failed", live])).toEqual([
      "your-results",
      "needs-you",
    ]);
  });

  it("still tells a person that their change was not made when somebody else made another one", async () => {
    const close = {
      things: ["shop.example.com"],
      path: "reach",
      summary: "Close shop.example.com",
    };
    const open = { ...close, by: "sam", summary: "Open shop.example.com to everyone who signs in" };
    const works = { 2: { state: "works", at: asked.now } } as const;
    const toldAfter = (later: Partial<Pressed>) =>
      told({ changes: [change(merged, later, "2"), change(moved, close)], progress: works });
    expect(await toldAfter(open)).toEqual([["needs-you", "Not done: Close shop.example.com"]]);
    expect(await toldAfter({ ...close, by: "sam" })).toEqual([]);
  });

  it("does not mourn the second of two equal presses", async () => {
    const twice = [change(moved, live, "2"), change(merged, live, "1")];
    const works = { 1: { state: "works", at: asked.now } } as const;
    expect(await told({ changes: twice, progress: works })).toHaveLength(1);
    const other = [
      change(moved, { ...live, summary: "Put x live" }, "2"),
      change(merged, live, "1"),
    ];
    expect(await told({ changes: other, progress: works })).toHaveLength(2);
  });

  it("forgets everything of a project that is retired", async () => {
    const gone = { things: ["project:shop"], by: "sam" };
    expect(await story(["works", gone], ["failed", { things: ["c"], path: "component" }])).toEqual(
      [],
    );
    expect(await story(["failed", gone], ["failed", { things: ["c"], path: "component" }])).toEqual(
      ["needs-you"],
    );
  });

  it("tells no one who may only look about what is deleted in a retired project", async () => {
    const retired = { since: "2026-12-01", until: "2027-01-01", by: "lea" };
    const { adapters } = tools({
      documents: documents({
        [`${shop}/project.yaml`]: {
          owner: "lea",
          members: { sam: "change", kim: "look" },
          privacy: "public",
          runs: "cloud",
          retired,
        },
        [`${shop}/resources/shop-db.yaml`]: { type: "database", runs: "cloud", retired },
      }),
    });
    for (const name of ["sam", "kim"]) {
      expect(await notices(adapters, { ...asked, who: { name, agent: false } })).toEqual([]);
    }
  });

  it("keeps a result when somebody else goes on with the same thing", async () => {
    expect(await story(["works", { ...live, by: "sam" }], ["works", live])).toEqual([
      "your-results",
    ]);
  });

  it("carries the run, and the way to try again", async () => {
    const found = await notices(tools({ changes: [change(moved)] }).adapters, asked);
    expect(found).toMatchObject([{ run: "1", way: { path: "retire" }, button: "Try again" }]);
  });

  it("says to bring the project back first for what was retired inside it", async () => {
    const retired = (until: string) => ({ since: "2026-12-01", until, by: "lea" });
    const file = `${shop}/project.yaml`;
    const held = {
      [file]: {
        owner: "lea",
        members: {},
        privacy: "public",
        runs: "cloud",
        retired: retired("2027-01-28"),
      },
      [`${shop}/resources/shop-db.yaml`]: {
        type: "database",
        runs: "cloud",
        retired: retired("2027-01-01"),
      },
    };
    const { adapters } = tools({ documents: documents(held) });
    expect(await notices(adapters, asked)).toMatchObject([
      {
        title: "You can bring shop-db back until 1 January 2027",
        text: "Bring the project shop back first. After that day, nothing of it is kept.",
        way: { path: "bring", answers: { what: "project:shop" } },
      },
    ]);
  });

  it("includes what they retired, in its last week", async () => {
    const until = (day: string) =>
      documents({
        [`${shop}/components/orders.yaml`]: {
          type: "service",
          image: "a.example/b:1",
          runs: "cloud",
          retired: { since: "2026-12-01", until: day, by: "lea" },
        },
      });
    expect(await told({ documents: until("2027-01-04") })).toEqual([
      ["later", "You can bring orders back until 4 January 2027"],
    ]);
    expect(await told({ documents: until("2027-01-05") })).toEqual([]);
    expect(await told({ documents: until("2026-12-28") })).toEqual([]);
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

it("tells the obstacle when there is nothing to tell from", async () => {
  const { adapters } = tools();
  const silent = { ...adapters, code: { ...adapters.code, changes: noAnswer } };
  const asked = { now: run.at, last: 50 };
  const lea = { name: "lea", agent: false };
  expect(await notices(silent, { ...asked, who: lea })).toMatchObject({
    title: "The code tool does not answer",
  });
  expect(await notices(adapters, { ...asked, who: { ...lea, name: "noa" } })).toMatchObject({
    title: "noa has no access yet",
  });
});
