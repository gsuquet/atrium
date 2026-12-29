import { env } from "cloudflare:test";
import { createGitHub } from "@atrium/adapters/github";
import { createIndexed, type Database, keptDeliveryInD1, keptInD1 } from "@atrium/adapters/indexed";
import type { Change, Pressed } from "@atrium/core";
import { beforeEach, describe, expect, it } from "vitest";
import {
  keepsTheContractOfChecks,
  keepsTheContractOfCode,
  keepsTheContractOfDelivery,
} from "../../adapters/src/contract.ts";
import { exampleDelivery } from "../../adapters/src/indexed/example-delivery.test-support.ts";
import limits from "../../limits.json" with { type: "json" };
import { exampleGitHub } from "./example-atrium.test-support.ts";

const place = "example/projects";
const tables = [
  "files_1",
  "changes_1",
  "versions_1",
  "state_1",
  "presses_1",
  "delivered_1",
  "delivery_1",
];

beforeEach(async () => {
  await env.INDEX.batch(tables.map((name) => env.INDEX.prepare(`DROP TABLE IF EXISTS ${name}`)));
});

const begin = (checks: string[]) => async () => {
  const github = exampleGitHub({ checks });
  const { code: source, lately } = createGitHub({
    token: "key-of-sam",
    repository: place,
    fetch: github.fetch,
    pause: async () => {},
    now: github.time,
  });
  const now = () => {
    github.wait(1);
    return github.time();
  };
  const kept = keptInD1(env.INDEX, place);
  const { code, refresh } = createIndexed({ source, lately, kept, behind: () => {}, now });
  await refresh();
  return {
    adapters: { code },
    async settle(id: string, failed?: string) {
      if (github.pulls[Number(id) - 1]?.state === "OPEN") github.finishChecks(id, failed);
      await refresh();
    },
  };
};

keepsTheContractOfCode("the index in D1", begin([]));
keepsTheContractOfChecks("the index in D1", begin(["types"]));
keepsTheContractOfDelivery("the index in D1", () => exampleDelivery(env.INDEX));

const pressedAt = (at: string, project: string): Pressed => ({
  path: "project",
  answers: { name: project },
  by: "sam",
  at,
  project,
  things: [`project:${project}`],
  summary: `Start a project called ${project}`,
  steps: ["Its space is prepared", `${project} is ready`],
  done: { title: `${project} is ready`, rows: [] },
  stays: "Nothing else changed",
  undo: { never: "It is new" },
});

const start = Date.parse("2026-12-29T12:00:00Z");
const manyChanges = Array.from({ length: 1000 }, (_, index): { change: Change } => {
  const at = new Date(start + index * 1000).toISOString();
  const pressed = pressedAt(at, `project-${index % 10}`);
  return { change: { id: String(index + 1), pressed, state: "merged", at, revision: "r" } };
});
const manyRepositories = Array.from({ length: 40 }, (_, index) => `a.example/sam/web-${index}`);
const versions = new Map(manyRepositories.map((name) => [name, { previews: [], older: [] }]));

function counting(database: Database) {
  const rows = { read: 0, written: 0 };
  const counted: Database = {
    prepare: (query) => database.prepare(query),
    async batch(statements) {
      const found = await database.batch(statements);
      for (const { meta } of found) {
        const { rows_read = 0, rows_written = 0 } = meta as Partial<Record<string, number>>;
        rows.read += rows_read;
        rows.written += rows_written;
      }
      return found;
    },
  };
  return { rows, counted };
}

describe("The rows of the index", () => {
  const refreshed = (askedAt: number) => ({
    askedAt,
    works: true,
    isMoving: false,
    files: { revision: "r", documents: new Map(), repositories: manyRepositories, askedAt },
    changes: manyChanges.slice(-100),
    gone: [],
    versions,
  });

  const failed = {
    state: "failed",
    while: "building",
    error: "It did not build",
    stillRuns: true,
  } as const;
  const works = { state: "works", at: "2026-12-29T12:03:00Z" } as const;
  const delivered = (state: "works" | "failed") => ({
    told: manyChanges.map(({ change: { id } }) => ({
      id,
      progress: state === "works" ? works : failed,
    })),
    works: true,
  });

  it("that a page reads stay under the limit, however many changes there are", async () => {
    const { rows, counted } = counting(env.INDEX);
    const kept = keptInD1(counted, place);
    const delivery = keptDeliveryInD1(counted, place);
    await kept.keep({ ...refreshed(1), changes: manyChanges });
    await delivery.keep({ ...delivered("works"), askedAt: 1 });
    rows.read = 0;
    await kept.read();
    await kept.versions(manyRepositories);
    const listed = { by: "lea", projects: ["project-1"], repositories: [], last: 100 };
    expect(await kept.changes(listed)).toHaveLength(30);
    const ids = manyChanges.slice(-30).map(({ change }) => change.id);
    expect((await delivery.told(ids)).told).toHaveLength(30);
    console.log(`A page reads ${rows.read} rows`);
    expect(rows.read).toBeLessThanOrEqual(limits.routeRowsReadFromIndex);
  });

  it("are written only when something changed", async () => {
    const { rows, counted } = counting(env.INDEX);
    const kept = keptInD1(counted, place);
    const delivery = keptDeliveryInD1(counted, place);
    await kept.keep({ ...refreshed(1), changes: manyChanges });
    await delivery.keep({ ...delivered("failed"), askedAt: 1 });
    Object.assign(rows, { read: 0, written: 0 });
    await kept.before();
    await kept.keep(refreshed(2));
    expect(await delivery.unfinished(new Date(start).toISOString())).toHaveLength(100);
    await delivery.keep({ ...delivered("failed"), askedAt: 2 });
    console.log(`A refresh reads ${rows.read} rows and writes ${rows.written}`);
    expect(rows.written).toBeLessThanOrEqual(limits.timerRowsWritten);
  });
});
