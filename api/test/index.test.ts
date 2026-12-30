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
  "files_2",
  "changes_1",
  "lists_1",
  "versions_2",
  "state_2",
  "presses_1",
  "delivery_1",
];

beforeEach(async () => {
  await env.INDEX.batch(tables.map((name) => env.INDEX.prepare(`DROP TABLE IF EXISTS ${name}`)));
});

function indexedAt(github: ReturnType<typeof exampleGitHub>) {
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
  return createIndexed({ source, lately, kept, behind: () => {}, now });
}

const begin = (checks: string[]) => async () => {
  const github = exampleGitHub({ checks });
  const { code, refresh } = indexedAt(github);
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

it("reads the files for the next page when a new Atrium gives their table another name", async () => {
  const github = exampleGitHub();
  await indexedAt(github).refresh();
  await env.INDEX.batch([env.INDEX.prepare("DROP TABLE files_2")]);
  github.wait(11_000);
  const { code } = indexedAt(github);
  expect((await code.read()).revision).toBe(github.head()?.oid);
});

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
const manyChanges = Array.from(
  { length: 1000 },
  (_, index): { change: Change; isOpen: boolean } => {
    const at = new Date(start + index * 1000).toISOString();
    const pressed = pressedAt(at, `project-${index % 10}`);
    return {
      change: { id: String(index + 1), pressed, state: "merged", at, revision: "r" },
      isOpen: false,
    };
  },
);
const manyRepositories = Array.from({ length: 40 }, (_, index) => `a.example/sam/web-${index}`);
const belongsTo = { projects: [], file: "atrium.yaml" };
const versions = new Map(
  manyRepositories.map((name) => [name, { belongsTo, previews: [], older: [] }]),
);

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
    isWhole: true,
    works: true,
    isMoving: false,
    files: { revision: "r", documents: new Map(), repositories: manyRepositories },
    changes: manyChanges.slice(-100),
    gone: [],
    versions,
  });

  const works = { state: "works", at: "2026-12-29T12:03:00Z" } as const;
  const told = new Map(
    manyChanges.slice(-300).map(({ change }) => [change.id, { progress: works, toldAt: 1 }]),
  );
  const delivered = { told, works: true };

  it("that a page reads stay under the limit, however many changes there are", async () => {
    const { rows, counted } = counting(env.INDEX);
    const kept = keptInD1(counted, place);
    const delivery = keptDeliveryInD1(counted, place);
    await kept.keep({ ...refreshed(1), changes: manyChanges });
    await delivery.keep({ ...delivered, askedAt: 1 });
    rows.read = 0;
    await kept.read();
    await kept.versions(manyRepositories);
    const listed = { by: "lea", projects: ["project-1"], repositories: [], last: 100 };
    expect(await kept.changes(listed)).toHaveLength(30);
    expect((await delivery.read()).told.size).toBe(300);
    console.log(`A page reads ${rows.read} rows`);
    expect(rows.read).toBeLessThanOrEqual(limits.routeRowsReadFromIndex);
  });

  it("are written only when something changed", async () => {
    const { rows, counted } = counting(env.INDEX);
    const kept = keptInD1(counted, place);
    const delivery = keptDeliveryInD1(counted, place);
    await kept.keep({ ...refreshed(1), changes: manyChanges });
    await delivery.keep({ ...delivered, askedAt: 1 });
    Object.assign(rows, { read: 0, written: 0 });
    await kept.before();
    await kept.keep({ ...refreshed(2), changes: [] });
    await delivery.before();
    await delivery.keep({ ...delivered, askedAt: 2 });
    console.log(`A refresh with nothing new reads ${rows.read} rows, writes ${rows.written}`);
    expect(rows.written).toBeLessThanOrEqual(limits.timerRowsWritten);
  });
});
