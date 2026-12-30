import type { Change, Delivery, MergedChange, Pressed, Progress } from "@atrium/core";
import { describe, expect, it } from "vitest";
import { keepsTheContractOfDelivery } from "../contract.ts";
import { exampleDatabase } from "./example-database.test-support.ts";
import { exampleDelivery } from "./example-delivery.test-support.ts";
import { createIndexedDelivery, keptDeliveryInD1, keptInD1 } from "./index.ts";

const place = "example/projects";
const minute = 60_000;
const day = 24 * 60 * minute;
const begins = Date.parse("2026-12-29T12:00:00Z");
const building: Progress = { state: "building" };
const works: Progress = { state: "works", at: "2026-12-29T12:03:00Z" };
const failed: Progress = {
  state: "failed",
  while: "building",
  error: "It did not build",
  stillRuns: true,
};

const merged = (id: string, at = begins, things: string[] = [id]): MergedChange => {
  const time = new Date(at).toISOString();
  const pressed = { by: "sam", at: time, project: "garden", things } as unknown as Pressed;
  return { id, pressed, state: "merged", at: time, revision: `r${id}` };
};

async function start(...changes: Change[]) {
  const database = exampleDatabase();
  const told = new Map<string, Progress>();
  const asked: string[][] = [];
  let clock = begins;
  let isAway = false;
  let wasBehind = 0;
  const source: Delivery = {
    tool: "example",
    works: async () => !isAway,
    async progress(all) {
      asked.push(all.map(({ id }) => id));
      if (isAway) throw new Error("It is away");
      return new Map([...told].filter(([id]) => all.some((change) => change.id === id)));
    },
  };
  const indexed = createIndexedDelivery({
    source,
    kept: keptDeliveryInD1(database.kept, place),
    behind: () => {
      wasBehind += 1;
    },
    now: () => clock,
  });
  await keptInD1(database.kept, place).keep({
    ...{ askedAt: begins, isWhole: true, works: true, isMoving: false, gone: [] },
    changes: changes.map((change) => ({ change, isOpen: false })),
  });
  const page = async () => Object.fromEntries(await indexed.delivery.progress(changes as never));
  return {
    ...{ ...indexed, database, told, asked, page },
    behind: () => wasBehind,
    wait: (milliseconds: number) => {
      clock += milliseconds;
    },
    goAway: () => {
      isAway = true;
    },
  };
}

keepsTheContractOfDelivery("The index of delivery", () => exampleDelivery(exampleDatabase().kept));

describe("What a page knows about delivery", () => {
  it("is what the last refresh found, and asks no tool", async () => {
    const { told, page, refresh, asked } = await start(merged("1"), merged("2"));
    expect(await page()).toEqual({});
    expect(asked).toEqual([]);
    told.set("1", building);
    await refresh();
    expect(await page()).toEqual({ "1": building });
    told.set("1", works).set("2", failed);
    await refresh();
    expect(await page()).toEqual({ "1": works, "2": failed });
    expect(asked).toHaveLength(2);
  });

  it("asks for a refresh while a new change may still move, and not for an old one", async () => {
    const { told, page, refresh, behind, wait } = await start(merged("1"));
    await page();
    expect(behind()).toBe(1);
    told.set("1", building);
    await refresh();
    await page();
    expect(behind()).toBe(2);
    told.set("1", works);
    await refresh();
    await page();
    expect(behind()).toBe(2);
    const old = await start(merged("1"));
    old.wait(day);
    await old.page();
    expect(old.behind()).toBe(0);
    wait(day);
    expect(await page()).toEqual({ "1": works });
  });

  it("does not say for ever that something is building", async () => {
    const { told, page, refresh, wait } = await start(merged("1"), merged("2"));
    told.set("1", building).set("2", failed);
    await refresh();
    told.clear();
    wait(16 * minute);
    expect(await page()).toEqual({ "2": failed });
  });

  it("still says that something is building when the tool said so again", async () => {
    const { told, page, refresh, wait } = await start(merged("1"));
    told.set("1", building);
    await refresh();
    wait(14 * minute);
    await refresh();
    wait(14 * minute);
    expect(await page()).toEqual({ "1": building });
  });

  it("watches a new change closely for half an hour", async () => {
    const { page, behind, wait } = await start(merged("1"));
    wait(29 * minute);
    await page();
    expect(behind()).toBe(1);
    wait(2 * minute);
    await page();
    expect(behind()).toBe(1);
  });

  it("does not say that a tool works when nobody asked it for long", async () => {
    const { delivery, refresh, wait, database } = await start();
    const kept = keptDeliveryInD1(database.kept, place);
    await refresh();
    expect(await delivery.works()).toBe(true);
    wait(14 * minute);
    await refresh();
    wait(14 * minute);
    expect(await delivery.works()).toBe(true);
    wait(2 * minute);
    await kept.claim(begins + 30 * minute, 0);
    expect(await delivery.works()).toBe(false);
  });

  it("keeps projects of another repository apart", async () => {
    const { told, refresh, database } = await start(merged("1"));
    told.set("1", works);
    await refresh();
    const other = keptDeliveryInD1(database.kept, "another/place");
    expect(await other.before()).toEqual({ told: new Map(), merged: [] });
  });
});

describe("The refresh of delivery", () => {
  it("asks once about all merged changes, then about those that do not work yet", async () => {
    const waiting: Change = { ...merged("3"), state: "checking" };
    const long = merged("4", begins - 8 * day);
    const nearly = merged("5", begins - 6 * day);
    const { told, refresh, asked } = await start(merged("1"), merged("2"), waiting, long, nearly);
    told.set("1", works).set("2", failed);
    await refresh();
    await refresh();
    expect(asked.map((ids) => ids.sort())).toEqual([
      ["1", "2", "4", "5"],
      ["2", "4", "5"],
    ]);
    told.set("4", works).set("5", works);
    told.set("2", works);
    await refresh();
    await refresh();
    expect(asked).toHaveLength(3);
  });

  it("still asks about an old change that was on its way, until it works", async () => {
    const { told, refresh, wait, page } = await start(merged("1"));
    told.set("1", { state: "starting" });
    await refresh();
    wait(8 * day);
    told.set("1", works);
    await refresh();
    expect(await page()).toEqual({ "1": works });
  });

  it("still asks about old files that failed, because every run applies them again", async () => {
    const version = { ...merged("2"), repository: "example/shop" };
    const { told, refresh, wait, asked } = await start(merged("1"), version);
    told.set("1", failed).set("2", failed);
    await refresh();
    wait(8 * day);
    await refresh();
    expect(asked.at(-1)).toEqual(["1"]);
  });

  const replaced = async (before: Progress) => {
    const opens = merged("1", begins, ["shop.example.com"]);
    const closes = merged("2", begins + minute, ["shop.example.com", "storefront"]);
    const all = await start(opens);
    all.told.set("1", before);
    await all.refresh();
    await keptInD1(all.database.kept, place).keep({
      ...{ askedAt: begins + minute, isWhole: true, works: true, isMoving: false, gone: [] },
      changes: [closes, opens].map((change) => ({ change, isOpen: false })),
    });
    all.told.set("1", works).set("2", works);
    await all.refresh();
    all.wait(day);
    return Object.fromEntries(await all.delivery.progress([closes, opens]));
  };

  it("does not take what undid a failed change for its success", async () => {
    expect(await replaced(failed)).toEqual({ "1": failed, "2": works });
  });

  it.each<[string, Partial<MergedChange>, string[], string]>([
    ["is about a version", { repository: "example/shop" }, ["shop.example.com"], "garden"],
    ["shares only some of its things", {}, ["shop.example.com"], "garden"],
    ["is of another project", {}, ["shop.example.com", "shop"], "yard"],
  ])("still asks about a failed change when the next one %s", async (_, more, things, project) => {
    const next = merged("2", begins + minute, things);
    const failing = merged(
      "1",
      begins,
      "repository" in more ? things : ["shop.example.com", "shop"],
    );
    const pressed = { ...next.pressed, project };
    const { told, refresh, asked } = await start({ ...next, ...more, pressed }, failing);
    told.set("1", failed);
    await refresh();
    await refresh();
    expect(asked.at(-1)).toContain("1");
  });

  it.each<[string, Progress | undefined]>([
    ["has no code", { state: "starting" }],
    ["was deleted", undefined],
  ])("no longer waits for a retired component whose Worker %s", async (_, says) => {
    const on = (path: string, change: MergedChange): MergedChange => ({
      ...change,
      pressed: { ...change.pressed, path } as Pressed,
    });
    const retires = on("retire", merged("3", begins + minute, ["shop", "live:shop"]));
    const other = on("component", merged("2", begins, ["blog", "live:blog"]));
    const adds = on("component", merged("1", begins, ["shop", "live:shop", "shop-db"]));
    const { told, refresh, asked, page } = await start(retires, other, adds);
    told.set("1", { state: "starting" }).set("2", { state: "starting" }).set("3", building);
    await refresh();
    expect(await page()).toMatchObject({ "1": { state: "starting" } });
    told.set("3", works).delete("1");
    if (says) told.set("1", says);
    await refresh();
    expect(await page()).toEqual({ "1": works, "2": { state: "starting" }, "3": works });
    await refresh();
    expect(asked.at(-1)).toEqual(["2"]);
  });

  it("does not leave a change on its way for ever once another one replaced it", async () => {
    expect(await replaced({ state: "starting" })).toEqual({ "1": works, "2": works });
  });

  it("still asks about a change that is applied while the next one goes in", async () => {
    const { told, refresh, asked } = await start(
      merged("2", begins + minute, ["shop"]),
      merged("1", begins, ["shop"]),
    );
    told.set("1", building);
    await refresh();
    await refresh();
    expect(asked.at(-1)).toEqual(["2", "1"]);
  });

  it("never takes back that a change works", async () => {
    const { told, refresh, page } = await start(merged("1"));
    told.set("1", works);
    await refresh();
    told.set("1", failed);
    await refresh();
    expect(await page()).toEqual({ "1": works });
  });

  it("does not let an older answer replace a newer one", async () => {
    const { page, database } = await start(merged("1"));
    const kept = keptDeliveryInD1(database.kept, place);
    const keep = (progress: Progress, askedAt: number) =>
      kept.keep({ told: new Map([["1", { progress, toldAt: askedAt }]]), works: true, askedAt });
    await keep(failed, begins + 2);
    await keep(building, begins + 1);
    expect(await page()).toEqual({ "1": failed });
  });

  it("keeps the newest change as the last one to forget", async () => {
    const { told, refresh, database } = await start(merged("1"), merged("2", begins + minute));
    told.set("2", works).set("1", works);
    await refresh();
    const { told: all } = await keptDeliveryInD1(database.kept, place).read();
    expect([...all.keys()]).toEqual(["1", "2"]);
  });

  it("does not grow for ever", async () => {
    const { told, refresh, database } = await start(merged("1"));
    const kept = keptDeliveryInD1(database.kept, place);
    const many = Array.from({ length: 600 }, (_, made) => [`old-${made}`, works] as const);
    await kept.keep({
      told: new Map(many.map(([id, progress]) => [id, { progress, toldAt: 1 }])),
      ...{ works: true, askedAt: 1 },
    });
    told.set("1", building);
    await refresh();
    const ids = [...(await kept.read()).told.keys()];
    expect(ids).toHaveLength(500);
    expect(ids.at(-1)).toBe("1");
  });

  it("tells the log when the database does not answer", async () => {
    const faults: (string | undefined)[] = [];
    const away = { ...exampleDatabase().kept, batch: () => Promise.reject(new Error("Away")) };
    const kept = keptDeliveryInD1(away, place, ({ fault }) => void faults.push(fault));
    await expect(kept.read()).rejects.toThrow("Away");
    expect(faults).toEqual(["Error: Away"]);
  });

  it("keeps what it knew when the tool does not answer, and says that it does not work", async () => {
    const { told, refresh, page, delivery, goAway } = await start(merged("1"));
    told.set("1", failed);
    await refresh();
    expect(await delivery.works()).toBe(true);
    goAway();
    await refresh();
    expect(await page()).toEqual({ "1": failed });
    expect(await delivery.works()).toBe(false);
  });

  it("runs for one page at a time, every ten seconds at most", async () => {
    const { catchUp, asked, wait } = await start(merged("1"));
    await Promise.all([catchUp(), catchUp()]);
    expect(asked).toHaveLength(1);
    wait(11_000);
    await catchUp();
    expect(asked).toHaveLength(2);
  });

  it("does not run for a page just after the timer", async () => {
    const { refresh, catchUp, asked } = await start(merged("1"));
    await refresh();
    await catchUp();
    expect(asked).toHaveLength(1);
  });
});
