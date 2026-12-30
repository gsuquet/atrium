import {
  type Change,
  type Json,
  type Listed,
  type Snapshot,
  unreadVersions,
  type Versions,
} from "@atrium/core";
import type { Database, Statement } from "../database.ts";

export interface State {
  triedAt: number;
  readAt: number;
  movedAt: number;
  works: boolean;
}

export interface KeptFiles extends Snapshot {
  repositories: readonly string[];
}

export interface FoundChange {
  change: Change;
  isOpen: boolean;
  repository?: string | null | undefined;
}

export interface ListedChange extends FoundChange {
  repository: string | null;
}

export interface Before {
  revision?: string;
  repositories: string[];
  changes: readonly ListedChange[];
}

export interface Refreshed {
  askedAt: number;
  isWhole: boolean;
  works: boolean;
  isMoving: boolean;
  files?: KeptFiles | undefined;
  changes: readonly FoundChange[];
  gone: readonly string[];
  versions?: ReadonlyMap<string, Versions | undefined>;
}

export interface Most {
  hour: number;
  minute: number;
}

export interface Kept {
  read(): Promise<{ snapshot?: Snapshot; state?: State }>;
  change(id: string): Promise<Change | undefined>;
  changes(asked: Listed): Promise<Change[]>;
  versions(repositories: readonly string[]): Promise<Map<string, Versions | undefined>>;
  before(): Promise<Before>;
  settled(ids: readonly string[]): Promise<{ id: string; isMerged: boolean }[]>;
  claim(now: number, pause: number): Promise<boolean>;
  mayPress(person: string, minute: number, most: Most): Promise<boolean>;
  keepSaved(saved: { change: Change; repository?: string }, now: number): Promise<void>;
  keepMoving(now: number): Promise<void>;
  keepVersions(versions: ReadonlyMap<string, Versions | undefined>, askedAt: number): Promise<void>;
  keepUnread(repositories: readonly string[]): Promise<void>;
  keep(refreshed: Refreshed): Promise<void>;
}

const tables = [
  `CREATE TABLE IF NOT EXISTS files_1 (
    place TEXT PRIMARY KEY, revision TEXT NOT NULL, documents TEXT NOT NULL,
    repositories TEXT NOT NULL
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS changes_1 (
    place TEXT NOT NULL, at TEXT NOT NULL, number INTEGER NOT NULL, id TEXT NOT NULL,
    person TEXT NOT NULL, project TEXT NOT NULL, repository TEXT, state TEXT NOT NULL,
    isOpen INTEGER NOT NULL, change TEXT NOT NULL,
    PRIMARY KEY (place, at, number, id)
  ) WITHOUT ROWID`,
  "CREATE UNIQUE INDEX IF NOT EXISTS changes_1_by_id ON changes_1 (place, id)",
  "CREATE INDEX IF NOT EXISTS changes_1_open ON changes_1 (place) WHERE isOpen = 1",
  "CREATE TABLE IF NOT EXISTS lists_1 (place TEXT PRIMARY KEY, changes TEXT NOT NULL) WITHOUT ROWID",
  `CREATE TABLE IF NOT EXISTS versions_2 (
    place TEXT NOT NULL, repository TEXT NOT NULL, versions TEXT,
    PRIMARY KEY (place, repository)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS state_2 (
    place TEXT PRIMARY KEY, triedAt INTEGER NOT NULL, readAt INTEGER NOT NULL DEFAULT 0,
    movedAt INTEGER NOT NULL DEFAULT 0, works INTEGER NOT NULL DEFAULT 0,
    askedAt TEXT NOT NULL DEFAULT '{}'
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS presses_1 (
    place TEXT NOT NULL, person TEXT NOT NULL, hour INTEGER NOT NULL, count INTEGER NOT NULL,
    minute INTEGER NOT NULL, inMinute INTEGER NOT NULL,
    PRIMARY KEY (place, person, hour)
  ) WITHOUT ROWID`,
];

const everywhere = "changes";
const lastListed = 300;
const mostLetters = 500_000;

const numberIn = (id: string) => Number(/\d{1,15}$/.exec(id)?.[0] ?? 0);

const rowOf = ({ change, isOpen, repository }: FoundChange) => {
  const own = change.state === "merged" ? change.repository : undefined;
  return JSON.stringify({
    number: numberIn(change.id),
    repository: own ?? repository ?? null,
    isOpen,
    change,
  });
};

function inParts(rows: readonly string[]): string[] {
  const parts: string[][] = [];
  let letters = mostLetters;
  for (const row of rows) {
    if (letters + row.length > mostLetters) {
      parts.push([]);
      letters = 0;
    }
    parts.at(-1)?.push(row);
    letters += row.length;
  }
  return parts.map((part) => `[${part.join(",")}]`);
}

export type Tell = (told: { doing: string; milliseconds: number; fault: string }) => void;

export function keptInD1(database: Database, place: string, tell?: Tell): Kept {
  const ask = (query: string, ...values: unknown[]) =>
    database.prepare(query).bind(place, ...values);

  async function runOnTables(statements: Statement[]) {
    try {
      return await database.batch(statements);
    } catch (error) {
      if (!/no such table/.test(String(error))) throw error;
      await database.batch(tables.map((table) => database.prepare(table)));
      return database.batch(statements);
    }
  }

  async function run(statements: Statement[]) {
    try {
      return await runOnTables(statements);
    } catch (error) {
      tell?.({ doing: "index", milliseconds: 0, fault: String(error) });
      throw error;
    }
  }

  async function rows<Row>(statement: Statement): Promise<Row[]> {
    const [found] = await run([statement]);
    return (found?.results ?? []) as Row[];
  }

  async function changed(statement: Statement): Promise<boolean> {
    return (await run([statement]))[0]?.meta.changes === 1;
  }

  const isLast = (askedAt: string) =>
    `NOT EXISTS (SELECT 1 FROM state_2 WHERE place = ?1 AND readAt > ${askedAt})`;

  const isLastOf = (about: string, askedAt: string) =>
    `NOT EXISTS (SELECT 1 FROM state_2, json_each(state_2.askedAt) AS asked
      WHERE state_2.place = ?1 AND asked.key = ${about} AND asked.value > ${askedAt})`;

  const isLastFor = (repository: string, askedAt: string) =>
    `CASE WHEN ${repository} IS NULL THEN ${isLast(askedAt)}
      ELSE ${isLastOf(`'${everywhere}'`, askedAt)} END`;

  const writeFiles = ({ revision, documents, repositories }: KeptFiles, askedAt: number) =>
    ask(
      `INSERT INTO files_1 (place, revision, documents, repositories)
      SELECT ?1, ?2, ?3, ?4 WHERE ${isLast("?5")}
      ON CONFLICT (place) DO UPDATE SET revision = excluded.revision,
        documents = excluded.documents, repositories = excluded.repositories
      WHERE excluded.revision <> files_1.revision OR excluded.documents <> files_1.documents
        OR excluded.repositories <> files_1.repositories`,
      revision,
      JSON.stringify([...documents]),
      JSON.stringify(repositories),
      askedAt,
    );

  const addChanges = `INSERT INTO changes_1
      (place, at, number, id, person, project, repository, state, isOpen, change)
    SELECT ?1, value ->> '$.change.pressed.at', value ->> '$.number', value ->> '$.change.id',
      value ->> '$.change.pressed.by', value ->> '$.change.pressed.project',
      value ->> '$.repository', value ->> '$.change.state', value ->> '$.isOpen',
      value -> '$.change'
    FROM json_each(?2) AS one`;

  const writeChanges = (all: readonly FoundChange[], askedAt: number) =>
    inParts(all.map(rowOf)).map((part) =>
      ask(
        `${addChanges} WHERE ${isLastFor("one.value ->> '$.repository'", "?3")}
        ON CONFLICT (place, id) DO UPDATE SET state = excluded.state, isOpen = excluded.isOpen,
          change = excluded.change, repository = COALESCE(excluded.repository, repository)
        WHERE (changes_1.state <> 'merged' OR (changes_1.isOpen = 1 AND excluded.state = 'merged'))
          AND (excluded.change <> changes_1.change OR excluded.isOpen <> changes_1.isOpen)`,
        part,
        askedAt,
      ),
    );

  const listChanges = () =>
    ask(
      `INSERT INTO lists_1 (place, changes)
      SELECT ?1, json_group_array(json_object(
        'change', json(change), 'isOpen', json(CASE isOpen WHEN 1 THEN 'true' ELSE 'false' END),
        'repository', repository
      ) ORDER BY at DESC, number DESC, id DESC)
      FROM (
        SELECT *, SUM(length(CAST(change AS BLOB))) OVER (
          ORDER BY at DESC, number DESC, id DESC ROWS UNBOUNDED PRECEDING
        ) AS size
        FROM (
          SELECT * FROM changes_1
          WHERE place = ?1 AND length(CAST(change AS BLOB)) <= ?3
          ORDER BY at DESC, number DESC, id DESC LIMIT ?2
        )
      )
      WHERE size <= ?3
      ON CONFLICT (place) DO UPDATE SET changes = excluded.changes`,
      lastListed,
      mostLetters,
    );

  const removeChanges = (gone: readonly string[], askedAt: number) =>
    ask(
      `DELETE FROM changes_1 WHERE place = ?1 AND id IN (SELECT value FROM json_each(?2))
        AND ${isLastFor("repository", "?3")}`,
      JSON.stringify(gone),
      askedAt,
    );

  const rowsOfVersions = (all: NonNullable<Refreshed["versions"]>) =>
    inParts(
      [...all].map(([repository, versions]) =>
        JSON.stringify({ repository, versions: versions ?? null }),
      ),
    );

  const addVersions = `INSERT INTO versions_2 (place, repository, versions)
    SELECT ?1, value ->> '$.repository', NULLIF(value -> '$.versions', 'null')
    FROM json_each(?2) AS one`;

  const writeVersions = (all: NonNullable<Refreshed["versions"]>, askedAt: number) =>
    rowsOfVersions(all).map((part) =>
      ask(
        `${addVersions} WHERE ${isLastOf("one.value ->> '$.repository'", "?3")}
        ON CONFLICT (place, repository) DO UPDATE SET versions = excluded.versions
        WHERE excluded.versions IS NOT versions_2.versions`,
        part,
        askedAt,
      ),
    );

  const latest = (asked: string) => `(
    SELECT json_group_object(key, latest) FROM (
      SELECT key, MAX(value) AS latest FROM (
        SELECT key, value FROM json_each(state_2.askedAt)
        UNION ALL SELECT key, value FROM json_each(${asked})
      ) GROUP BY key
    )
  )`;

  const askedOf = (all: readonly string[], askedAt: number) =>
    JSON.stringify(Object.fromEntries(all.map((one) => [one, askedAt])));

  const nowMoving = (now: number) =>
    ask("UPDATE state_2 SET movedAt = MAX(movedAt, ?2) WHERE place = ?1", now);

  const askForList = () => ask("SELECT changes FROM lists_1 WHERE place = ?1");

  const listed = (found: Awaited<ReturnType<typeof run>>[number] | undefined) => {
    const [list] = (found?.results ?? []) as { changes: string }[];
    return list ? (JSON.parse(list.changes) as ListedChange[]) : [];
  };

  return {
    async read() {
      const [files, states] = await run([
        ask("SELECT revision, documents FROM files_1 WHERE place = ?1"),
        ask("SELECT triedAt, readAt, movedAt, works FROM state_2 WHERE place = ?1"),
      ]);
      const [file] = (files?.results ?? []) as { revision: string; documents: string }[];
      const [state] = (states?.results ?? []) as (Omit<State, "works"> & { works: number })[];
      return {
        ...(file && {
          snapshot: {
            revision: file.revision,
            documents: new Map(JSON.parse(file.documents) as [string, Json][]),
          },
        }),
        ...(state && { state: { ...state, works: state.works === 1 } }),
      };
    },
    async change(id) {
      const query = "SELECT change FROM changes_1 WHERE place = ?1 AND id = ?2";
      const [found] = await rows<{ change: string }>(ask(query, id));
      return found && (JSON.parse(found.change) as Change);
    },
    async changes({ by, projects, repositories, last }) {
      const [list] = await run([askForList()]);
      const asked = new Set(repositories.map((name) => name.toLowerCase()));
      return listed(list)
        .filter(
          ({ change: { pressed }, repository }) =>
            (pressed.by === by || projects.includes(pressed.project)) &&
            (repository === null || asked.has(repository.toLowerCase())),
        )
        .slice(0, last)
        .map(({ change }) => change);
    },
    async versions(repositories) {
      const found = await rows<{ repository: string; versions: string | null }>(
        ask("SELECT repository, versions FROM versions_2 WHERE place = ?1"),
      );
      const asked = found.filter(({ repository }) => repositories.includes(repository));
      return new Map(
        asked.map(({ repository, versions }) => [
          repository,
          versions === null ? undefined : (JSON.parse(versions) as Versions),
        ]),
      );
    },
    async before() {
      const [files, list, open] = await run([
        ask("SELECT revision, repositories FROM files_1 WHERE place = ?1"),
        askForList(),
        ask("SELECT change, repository FROM changes_1 WHERE place = ?1 AND isOpen = 1"),
      ]);
      const last = listed(list);
      const isListed = new Set(last.map(({ change }) => change.id));
      const older = (
        (open?.results ?? []) as {
          change: string;
          repository: string | null;
        }[]
      )
        .map(({ change, repository }) => ({
          change: JSON.parse(change) as Change,
          isOpen: true,
          repository,
        }))
        .filter(({ change }) => !isListed.has(change.id));
      const [file] = (files?.results ?? []) as { revision: string; repositories: string }[];
      return {
        ...(file && { revision: file.revision }),
        repositories: file ? (JSON.parse(file.repositories) as string[]) : [],
        changes: [...last, ...older],
      };
    },
    async settled(ids) {
      const found = await rows<{ id: string; state: string }>(
        ask(
          `SELECT id, state FROM changes_1
          WHERE place = ?1 AND id IN (SELECT value FROM json_each(?2)) AND isOpen = 0`,
          JSON.stringify(ids),
        ),
      );
      return found.map(({ id, state }) => ({ id, isMerged: state === "merged" }));
    },
    claim: (now, pause) =>
      changed(
        ask(
          `INSERT INTO state_2 (place, triedAt) VALUES (?1, ?2)
          ON CONFLICT (place) DO UPDATE SET triedAt = excluded.triedAt
          WHERE state_2.triedAt <= ?3`,
          now,
          now - pause,
        ),
      ),
    async mayPress(person, minute, most) {
      const hour = Math.floor(minute / 60);
      const [, found] = await run([
        ask("DELETE FROM presses_1 WHERE place = ?1 AND hour < ?2", hour),
        ask(
          `INSERT INTO presses_1 (place, person, hour, count, minute, inMinute)
          VALUES (?1, ?2, ?3, 1, ?4, 1)
          ON CONFLICT (place, person, hour) DO UPDATE SET count = count + 1,
            minute = excluded.minute,
            inMinute = CASE minute WHEN excluded.minute THEN inMinute + 1 ELSE 1 END
          WHERE count < ?5 AND (minute <> excluded.minute OR inMinute < ?6)`,
          person,
          hour,
          minute,
          most.hour,
          most.minute,
        ),
      ]);
      return found?.meta.changes === 1;
    },
    async keepSaved(saved, now) {
      await run([
        ask(
          `${addChanges} WHERE true
          ON CONFLICT (place, id) DO UPDATE SET
            repository = COALESCE(repository, excluded.repository)`,
          `[${rowOf({ ...saved, isOpen: true })}]`,
        ),
        listChanges(),
        nowMoving(now),
      ]);
    },
    async keepMoving(now) {
      await run([nowMoving(now)]);
    },
    async keepVersions(versions, askedAt) {
      await run([
        ...writeVersions(versions, askedAt),
        ask(
          `UPDATE state_2 SET askedAt = ${latest("?2")} WHERE place = ?1`,
          askedOf([...versions.keys()], askedAt),
        ),
      ]);
    },
    async keepUnread(repositories) {
      const all = new Map(repositories.map((repository) => [repository, unreadVersions]));
      const add = `${addVersions} WHERE true ON CONFLICT (place, repository) DO NOTHING`;
      await run(rowsOfVersions(all).map((part) => ask(add, part)));
    },
    async keep({ askedAt, isWhole, works, isMoving, files, changes, gone, versions }) {
      await run([
        ...(files ? [writeFiles(files, askedAt)] : []),
        ...writeChanges(changes, askedAt),
        ...(gone.length > 0 ? [removeChanges(gone, askedAt)] : []),
        ...(changes.length + gone.length > 0 ? [listChanges()] : []),
        ...(versions ? writeVersions(versions, askedAt) : []),
        ask(
          `INSERT INTO state_2 (place, triedAt, readAt, movedAt, works, askedAt)
          VALUES (?1, ?2, ?2, ?3, ?4, ?5)
          ON CONFLICT (place) DO UPDATE SET triedAt = MAX(state_2.triedAt, excluded.triedAt),
            readAt = MAX(state_2.readAt, excluded.readAt),
            works = CASE WHEN excluded.readAt >= state_2.readAt THEN excluded.works
              ELSE state_2.works END,
            movedAt = CASE WHEN state_2.movedAt > excluded.readAt
                OR state_2.readAt > excluded.readAt THEN state_2.movedAt
              WHEN ?6 = 0 THEN MAX(state_2.movedAt, excluded.movedAt)
              ELSE excluded.movedAt END,
            askedAt = ${latest("excluded.askedAt")}`,
          askedAt,
          isMoving ? askedAt : 0,
          works ? 1 : 0,
          askedOf([...(isWhole ? [everywhere] : []), ...(versions?.keys() ?? [])], askedAt),
          isWhole ? 1 : 0,
        ),
      ]);
    },
  };
}
