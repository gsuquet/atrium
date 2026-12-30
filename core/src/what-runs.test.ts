import { describe, expect, it } from "vitest";
import { documents, shop } from "./example.test-support.ts";
import { change, tools } from "./example-tools.test-support.ts";
import { runs as latest } from "./follow.ts";
import { isObstacle } from "./path.ts";
import type { Answers, Change, Pressed, Progress, Versions } from "./ports.ts";
import { projects } from "./read.ts";
import { pathsFor, prepare } from "./run.ts";

const now = "2026-12-29T12:00:00Z";
const as = { who: { name: "lea", agent: false }, now };
const repository = "code.example.com/lea/storefront";
const version = (id: string) => ({ id, name: `version ${id}`, note: "" });
const held = (live: string, ...older: string[]): Versions => ({
  live: version(live),
  belongsTo: { projects: ["shop"], file: "names.yaml" },
  previews: [{ ...version("c5"), works: true, checks: "passed", fits: true }],
  older: older.map(version),
});

const works: Progress = { state: "works", at: now };
const building: Progress = { state: "building" };
const failed: Progress = { state: "failed", while: "starting", error: "No", stillRuns: true };
const lost: Progress = { ...failed, stillRuns: false };

type Told = [
  progress: Progress | "checking" | "check failed" | "no report",
  pressed: Partial<Pressed>,
];

const goes = (path: "live" | "back", to: string, from?: string): Partial<Pressed> => ({
  path,
  answers: { what: "storefront", version: to },
  things: ["live:storefront"],
  summary: `${path} ${to}`,
  undo: from
    ? { text: "Go back", path: "back", answers: { what: "storefront", version: from } }
    : { never: "Nothing was live before." },
});
const names = ["storefront", "live:storefront", "shop.example.com"];
const retire = { path: "retire", things: names, summary: "Retire storefront" };
const bring = { path: "bring", things: names, summary: "Bring storefront back" };
const create = { path: "component", things: ["live:storefront"], summary: "Add storefront" };
const connect = { path: "resource", things: ["storefront>shop-db"], summary: "Connect" };

const stateOf = (progress: Told[0]) => {
  if (progress === "checking") return { state: "checking" } as const;
  return progress === "check failed"
    ? ({ state: "stopped", because: "check", check: "test" } as const)
    : ({ state: "merged", at: now, revision: "r" } as const);
};

function after(told: readonly Told[], versions: Versions, files = {}) {
  const idOf = (at: number) => String(told.length - at);
  const changes: Change[] = told.map(([progress, pressed], at) =>
    change(stateOf(progress), pressed, idOf(at)),
  );
  const progress = Object.fromEntries(
    told.flatMap(([one], at) => (typeof one === "string" ? [] : [[idOf(at), one]])),
  );
  const { adapters } = tools({ documents: documents(files), changes, progress });
  return {
    ...adapters,
    code: { ...adapters.code, versions: async () => new Map([[repository, versions]]) },
  };
}

async function shopAfter(...given: Parameters<typeof after>) {
  const found = await projects(after(...given), as);
  if (isObstacle(found)) throw new Error(found.title);
  const seen = found.projects.find(({ name }) => name === "shop");
  const storefront = seen?.components.find(({ name }) => name === "storefront");
  if (!seen || !storefront) throw new Error("No shop");
  return { seen, storefront };
}

async function onLive(...given: Parameters<typeof after>) {
  const { versions } = (await shopAfter(...given)).storefront;
  if (typeof versions !== "object") throw new Error("No versions");
  const { live, next, older } = versions;
  return {
    live: live?.id,
    next: next && [next.id, next.state],
    older: older.map(({ id, failed: never }) => (never ? `${id} never ran` : id)),
  };
}

const up = goes("live", "c4", "c3");
const undone = goes("back", "c3");

describe("the version that runs", () => {
  it.each<[string, Told[], Versions, Awaited<ReturnType<typeof onLive>>]>([
    ["is the one in Git", [], held("c3", "c2"), { live: "c3", next: undefined, older: ["c2"] }],
    [
      "is still the one before while the next one moves",
      [[building, up]],
      held("c4", "c3"),
      { live: "c3", next: ["c4", "moving"], older: [] },
    ],
    [
      "is still the one before when the next one did not start",
      [[failed, up]],
      held("c4", "c3", "c2"),
      { live: "c3", next: ["c4", "failed"], older: ["c2"] },
    ],
    [
      "is none when what ran before stopped too",
      [[lost, up]],
      held("c4", "c3"),
      { live: undefined, next: ["c4", "failed"], older: ["c3"] },
    ],
    [
      "never was the one that did not start, while the way back is built",
      [
        [building, undone],
        [failed, up],
      ],
      held("c3", "c4"),
      { live: "c3", next: undefined, older: ["c4 never ran"] },
    ],
    [
      "never was the one that did not start, when the way back fails too",
      [
        [failed, undone],
        [failed, up],
      ],
      held("c3", "c4"),
      { live: "c3", next: undefined, older: ["c4 never ran"] },
    ],
    [
      "is the last one that worked after two moves that failed",
      [
        [failed, goes("live", "c5", "c3")],
        [failed, up],
        [works, goes("live", "c3", "c2")],
      ],
      held("c5", "c4", "c3"),
      { live: "c3", next: ["c5", "failed"], older: ["c4 never ran"] },
    ],
    [
      "is none until the way back works, when everything stopped",
      [
        [building, undone],
        [lost, up],
      ],
      held("c3", "c4"),
      { live: undefined, next: ["c3", "moving"], older: ["c4 never ran"] },
    ],
    [
      "is none while the first one is built",
      [[building, create]],
      held("c1"),
      { live: undefined, next: ["c1", "moving"], older: [] },
    ],
    [
      "is none when no version ever started",
      [
        [failed, goes("live", "c4")],
        [failed, create],
      ],
      held("c4", "c1"),
      { live: undefined, next: ["c4", "failed"], older: ["c1"] },
    ],
    [
      "is none while the component comes back",
      [
        [building, bring],
        [works, retire],
      ],
      held("c3"),
      { live: undefined, next: ["c3", "moving"], older: [] },
    ],
    [
      "goes on when it comes back before it ever stopped",
      [
        [building, bring],
        [failed, retire],
      ],
      held("c3"),
      { live: "c3", next: undefined, older: [] },
    ],
    [
      "is what somebody put there in Git after the last move",
      [[failed, up]],
      held("c9", "c4", "c3"),
      { live: "c9", next: undefined, older: ["c4 never ran", "c3"] },
    ],
    [
      "never was the one that failed after the way back was pressed",
      [
        [works, goes("back", "c3", "c4")],
        [failed, up],
      ],
      held("c3", "c4"),
      { live: "c3", next: undefined, older: ["c4 never ran"] },
    ],
    [
      "does not forget that a version ran once",
      [
        [works, up],
        [failed, undone],
        [works, up],
      ],
      held("c4", "c3"),
      { live: "c4", next: undefined, older: ["c3"] },
    ],
    [
      "does not change with what a check stopped, or with a move of another component",
      [
        ["check failed", up],
        [failed, { ...up, things: ["live:orders"] }],
      ],
      held("c3", "c2"),
      { live: "c3", next: undefined, older: ["c2"] },
    ],
  ])("%s", async (_, told, versions, wanted) => {
    expect(await onLive(told, versions)).toEqual(wanted);
  });

  it("does not go further back than the last change when delivery says nothing", async () => {
    const adapters = after(
      [
        [building, up],
        [building, goes("live", "c3", "c2")],
      ],
      held("c4", "c3"),
    );
    adapters.delivery.progress = async () => new Map();
    const found = await projects(adapters, as);
    if (isObstacle(found)) throw new Error(found.title);
    const [, storefront] = found.projects[0]?.components ?? [];
    expect(storefront?.versions).toMatchObject({ live: { id: "c3" }, next: { id: "c4" } });
  });
});

it("is the same for two components from one repository", async () => {
  const twin = { type: "web-app", repository, runs: "cloud", uses: [] };
  const files = { [`${shop}/components/twin.yaml`]: twin };
  const { seen } = await shopAfter([[failed, up]], held("c4", "c3"), files);
  expect(seen.components.find(({ name }) => name === "twin")?.versions).toMatchObject({
    live: { id: "c3" },
    next: { id: "c4", state: "failed" },
  });
});

it("shows the signs that hide in the name of a version, on the page and in the path", async () => {
  const versions = held("c3");
  versions.previews = versions.previews.map((one) => ({ ...one, name: "fix\u200b-\u202etypo" }));
  const adapters = after([], versions);
  const found = await projects(adapters, as);
  const answers = { what: "storefront", version: "c5" };
  const { questions } = await prepare(adapters, { ...as, path: "live", answers });
  const name = "fix[U+200B]-[U+202E]typo";
  expect(JSON.stringify(found)).toContain(name);
  expect(JSON.stringify(questions)).toContain(name);
});

describe("a version that somebody replaced while it was still on its way", () => {
  const next = goes("live", "c5", "c3");

  it.each([building, failed])("runs once it works, whatever the next one does", async (now) => {
    const told: Told[] = [
      [now, next],
      [works, up],
    ];
    expect((await onLive(told, held("c5", "c4", "c3"))).live).toBe("c4");
  });

  it("does not run when it failed", async () => {
    const told: Told[] = [
      [building, next],
      [failed, up],
    ];
    expect((await onLive(told, held("c5", "c4", "c3"))).live).toBe("c3");
  });
});

describe("a version that nothing reports about", () => {
  const nobodySays: Parameters<typeof after> = [[["no report", up]], held("c4", "c3")];

  it("is shown as moved, without a word that it is live", async () => {
    const { versions } = (await shopAfter(...nobodySays)).storefront;
    expect(versions).toMatchObject({
      live: { id: "c3" },
      next: { id: "c4", state: "moving", noReport: true },
    });
  });

  it("follows what somebody merged by hand in between", async () => {
    const byHand: Told[] = [
      ["no report", goes("live", "c4", "c3")],
      ["no report", goes("live", "c2", "c1")],
    ];
    expect((await onLive(byHand, held("c4", "c3", "c2"))).live).toBe("c3");
  });

  it("is the one that a path goes back from", async () => {
    const answers = { what: "storefront", version: "c3" };
    const found = await prepare(after(...nobodySays), { ...as, path: "back", answers });
    if (found.state !== "ready") throw new Error(found.state);
    expect(found.shown.changes).toEqual([
      { name: "On Live", value: "From version c4 to version c3" },
    ]);
  });
});

describe("what a path says of Live", () => {
  const prepared = (path: "live" | "back", to: string, ...given: Parameters<typeof after>) =>
    prepare(after(...given), { ...as, path, answers: { what: "storefront", version: to } });
  const shown = async (...given: Parameters<typeof prepared>) => {
    const found = await prepared(...given);
    if (found.state !== "ready") throw new Error(found.state);
    return { ...found.shown, stays: JSON.parse(found.seen).stays };
  };

  it("names what runs, not what did not start", async () => {
    expect(await shown("live", "c5", [[failed, up]], held("c4", "c3"))).toMatchObject({
      stays: "Live went on running version c3",
      undo: { text: "Go back to version c3", answers: { version: "c3" } },
      changes: expect.arrayContaining([{ name: "On Live now", value: "version c3" }]),
    });
  });

  it("offers no way back to a version that did not start", async () => {
    expect(await shown("back", "c3", [[failed, up]], held("c4", "c3"))).toMatchObject({
      stays: "Live went on running version c3",
      undo: { never: "version c4 did not work, so you cannot go back to it." },
      changes: [{ name: "On Live", value: "version c3, which still runs" }],
    });
  });

  it("can still return to a version that was only on its way", async () => {
    expect(await shown("back", "c3", [[building, up]], held("c4", "c3"))).toMatchObject({
      undo: { answers: { version: "c4" } },
    });
  });

  it("does not say that something runs when nothing does", async () => {
    expect(await shown("back", "c3", [[lost, up]], held("c4", "c3"))).toMatchObject({
      stays: "Nothing ran on Live",
      changes: [{ name: "On Live", value: "version c3" }],
    });
  });
});

describe("what is not true yet", () => {
  const retired = { since: "2026-12-29", until: "2027-01-28", by: "lea" };
  const file = `${shop}/components/storefront.yaml`;
  const gone = {
    [file]: { type: "web-app", repository, runs: "paid", uses: [], retired },
  };

  it("is that something is retired, until its change works", async () => {
    const seen = async (progress: Progress) => {
      const { seen: project, storefront } = await shopAfter([[progress, retire]], held("c3"), gone);
      return [storefront.unsettled, project.endpoints[0]?.unsettled, project.cost];
    };
    const moving = { run: "1", state: "moving" };
    const stopped = { run: "1", state: "failed" };
    expect(await seen(building)).toEqual([moving, moving, 3]);
    expect(await seen(failed)).toEqual([stopped, stopped, 3]);
    expect(await seen(works)).toEqual([undefined, undefined, 0]);
  });

  it("is who can open an address, until its change works", async () => {
    const close = { path: "reach", things: ["shop.example.com"], summary: "Close" };
    const of = async (...told: Told[]) =>
      (await shopAfter(told, held("c3"))).seen.endpoints[0]?.unsettled;
    expect(await of([failed, close])).toEqual({ run: "1", state: "failed" });
    expect(await of(["checking", close])).toBeUndefined();
    expect(await of(["check failed", close], [building, close])).toEqual({
      run: "1",
      state: "moving",
    });
    expect(await of(["checking", close], [failed, close])).toEqual({ run: "1", state: "failed" });
  });

  it("is that a project is retired, with everything in it", async () => {
    const everything = { path: "retire", things: ["project:shop", ...names] };
    const project = { owner: "lea", members: {}, privacy: "public", runs: "cloud", retired };
    const files = { [`${shop}/project.yaml`]: project };
    const { seen, storefront } = await shopAfter([[failed, everything]], held("c3"), files);
    expect([seen.unsettled?.state, storefront.unsettled?.state]).toEqual(["failed", "failed"]);
  });

  it("does not hang on a change of what it is connected to", async () => {
    const { storefront } = await shopAfter([[failed, connect]], held("c3"));
    expect(storefront.unsettled).toBeUndefined();
  });

  it("is settled once a later version works", async () => {
    const { storefront } = await shopAfter(
      [
        [works, goes("live", "c4")],
        [failed, create],
      ],
      held("c4", "c1"),
    );
    expect(storefront.unsettled).toBeUndefined();
  });
});

describe("what a path says after a change that did not work", () => {
  const address = "shop.example.com";
  const endpoint = (audience: string) => ({
    [`${shop}/endpoints/${address}.yaml`]: { to: "storefront", openTo: audience },
  });
  const reaching = { path: "reach", things: [address], summary: "Change it" };
  const asked = (
    told: Told[],
    files: Parameters<typeof documents>[0],
    path: "reach" | "bring" | "retire" | "endpoint",
    answers: Answers,
  ) => prepare(after(told, held("c3"), files), { ...as, path, answers });
  const shown = async (...given: Parameters<typeof asked>) => {
    const found = await asked(...given);
    if (found.state !== "ready") throw new Error(JSON.stringify(found));
    const { undo, changes, warnings, checks } = found.shown;
    const row = (name: string) => changes.find((one) => one.name === name)?.value;
    return { undo, row, warnings, checks, stays: JSON.parse(found.seen).stays };
  };

  it("does not take an address for closed when closing it failed", async () => {
    const files = endpoint("nobody");
    const listed = (await pathsFor(after([[failed, reaching]], held("c3"), files), as)) as {
      id: string;
      obstacle?: object;
    }[];
    expect(listed.find(({ id }) => id === "reach")?.obstacle).toBeUndefined();
    const { questions } = await asked([[failed, reaching]], files, "reach", { what: address });
    const who = questions.find(({ key }) => key === "who");
    expect(who?.hint).toBe("Its last change did not work, so Atrium cannot say who can today.");
    expect(who?.refused?.[0]).toMatchObject({
      value: "nobody",
      why: "Git asks for this already, but the change did not work.",
    });
    const { row, stays, undo } = await shown([[failed, reaching]], files, "reach", {
      what: address,
      who: "internet",
    });
    expect(row("Open to")).toBe("Everyone on the internet");
    expect(stays).toBe(`${address} stayed as it was`);
    expect(undo).toMatchObject({ text: "Close it again", path: "reach" });
  });

  it("does not say that nothing uses what an address may still lead to", async () => {
    const { warnings, checks } = await shown([[failed, reaching]], endpoint("nobody"), "retire", {
      what: "storefront",
    });
    expect(warnings).toEqual([`${address} stops for whoever can still open it.`]);
    expect(checks).toEqual([]);
  });

  it("does not open an address again that may never have closed", async () => {
    const { row, stays } = await shown([[failed, reaching]], endpoint("nobody"), "endpoint", {
      what: "storefront",
      name: address,
    });
    expect(row("Opens again")).toBeUndefined();
    expect(row("Address")).toBe(address);
    expect(stays).toBe(`${address} stayed as it was`);
  });

  it("does not say who an address is open to while that changes", async () => {
    const { questions } = await asked([[building, reaching]], endpoint("platform"), "reach", {
      what: address,
    });
    expect(questions.find(({ key }) => key === "who")).toMatchObject({
      hint: "A change of it is still on its way.",
      refused: [{ why: "This is on its way already." }],
    });
  });

  it("does not say that something starts again when it never stopped", async () => {
    const files = {
      [`${shop}/components/storefront.yaml`]: {
        type: "web-app",
        repository,
        runs: "paid",
        uses: [],
        retired: { since: "2026-12-29", until: "2027-01-28", by: "lea" },
      },
    };
    const { row, stays } = await shown([[failed, retire]], files, "bring", { what: "storefront" });
    expect(row("Starts again")).toBeUndefined();
    expect(row("Runs")).toBe("storefront");
    expect(row("Cost")).toBe("About €3 a month");
    expect(stays).toBe("storefront stayed as it was");
  });

  it("does not say that something went on when bringing it back failed", async () => {
    const { stays } = await shown([[lost, bring]], {}, "retire", { what: "storefront" });
    expect(stays).toBe("storefront stayed as it was");
  });
});

it("says which changes a later one has overtaken", async () => {
  const told: Told[] = [
    [works, connect],
    [failed, undone],
    [failed, up],
  ];
  const found = await latest(after(told, held("c3", "c4")), { ...as, last: 9 });
  if (isObstacle(found)) throw new Error(found.title);
  expect(found.map(({ id, overtaken }) => [id, overtaken])).toEqual([
    ["3", undefined],
    ["2", undefined],
    ["1", true],
  ]);
});
