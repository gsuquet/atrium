import type { Change, Json, Listed, Snapshot, Versions } from "@atrium/core";
import type { Database, Statement } from "../database.ts";

export interface State {
  triedAt: number;
  readAt: number;
  movedAt: number;
  works: boolean;
}

export interface Before {
  revision?: string;
  repositories: string[];
  waiting: string[];
}

export interface KeptFiles extends Snapshot {
  repositories: readonly string[];
  askedAt: number;
}

export interface KeptChange {
  change: Change;
  repository?: string;
}

export interface Refreshed {
  askedAt: number;
  works: boolean;
  isMoving: boolean;
  files?: KeptFiles | undefined;
  changes: readonly KeptChange[];
  gone: readonly string[];
  versions?: ReadonlyMap<string, Versions | undefined>;
}

export interface Kept {
  read(): Promise<{ snapshot?: Snapshot; state?: State }>;
  change(id: string): Promise<Change | undefined>;
  changes(asked: Listed): Promise<Change[]>;
  versions(repositories: readonly string[]): Promise<Map<string, Versions | undefined>>;
  before(): Promise<Before>;
  claim(now: number, pause: number): Promise<boolean>;
  mayPress(person: string, hour: number, most: number): Promise<boolean>;
  keepSaved(saved: KeptChange, now: number): Promise<void>;
  keepVersions(versions: Refreshed["versions"], askedAt: number): Promise<void>;
  keep(refreshed: Refreshed): Promise<void>;
}

const tables = [
  `CREATE TABLE IF NOT EXISTS files_1 (
    place TEXT PRIMARY KEY, revision TEXT NOT NULL, documents TEXT NOT NULL,
    repositories TEXT NOT NULL, askedAt INTEGER NOT NULL
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS changes_1 (
    place TEXT NOT NULL, at TEXT NOT NULL, number INTEGER NOT NULL, id TEXT NOT NULL,
    person TEXT NOT NULL, project TEXT NOT NULL, repository TEXT, state TEXT NOT NULL,
    askedAt INTEGER NOT NULL, change TEXT NOT NULL,
    PRIMARY KEY (place, at, number, id)
  ) WITHOUT ROWID`,
  "CREATE UNIQUE INDEX IF NOT EXISTS changes_1_by_id ON changes_1 (place, id)",
  `CREATE INDEX IF NOT EXISTS changes_1_waiting ON changes_1 (place, id)
    WHERE state = 'checking'`,
  `CREATE TABLE IF NOT EXISTS versions_1 (
    place TEXT NOT NULL, repository TEXT NOT NULL, versions TEXT, askedAt INTEGER NOT NULL,
    PRIMARY KEY (place, repository)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS state_1 (
    place TEXT PRIMARY KEY, triedAt INTEGER NOT NULL, readAt INTEGER NOT NULL DEFAULT 0,
    movedAt INTEGER NOT NULL DEFAULT 0, works INTEGER NOT NULL DEFAULT 0
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS presses_1 (
    place TEXT NOT NULL, person TEXT NOT NULL, hour INTEGER NOT NULL, count INTEGER NOT NULL,
    PRIMARY KEY (place, person, hour)
  ) WITHOUT ROWID`,
];

const lastListed = 300;
const mostLetters = 500_000;

const numberIn = (id: string) => Number(/\d{1,15}$/.exec(id)?.[0] ?? 0);

const rowOf = ({ change, repository }: KeptChange) => {
  const own = change.state === "merged" ? change.repository : undefined;
  return JSON.stringify({
    number: numberIn(change.id),
    repository: own ?? repository ?? null,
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

  const writeFiles = ({ revision, documents, repositories, askedAt }: KeptFiles) =>
    ask(
      `INSERT INTO files_1 (place, revision, documents, repositories, askedAt)
      VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT (place) DO UPDATE SET revision = excluded.revision,
        documents = excluded.documents, repositories = excluded.repositories,
        askedAt = excluded.askedAt
      WHERE excluded.askedAt >= files_1.askedAt AND excluded.revision <> files_1.revision`,
      revision,
      JSON.stringify([...documents]),
      JSON.stringify(repositories),
      askedAt,
    );

  const writeChanges = (all: readonly KeptChange[], askedAt: number) =>
    inParts(all.map(rowOf)).map((part) =>
      ask(
        `INSERT INTO changes_1
          (place, at, number, id, person, project, repository, state, askedAt, change)
        SELECT ?1, value ->> '$.change.pressed.at', value ->> '$.number', value ->> '$.change.id',
          value ->> '$.change.pressed.by', value ->> '$.change.pressed.project',
          value ->> '$.repository', value ->> '$.change.state', ?3, value -> '$.change'
        FROM json_each(?2) WHERE true
        ON CONFLICT (place, id) DO UPDATE SET state = excluded.state, change = excluded.change,
          repository = COALESCE(excluded.repository, changes_1.repository),
          askedAt = excluded.askedAt
        WHERE excluded.askedAt >= changes_1.askedAt AND excluded.change <> changes_1.change
          AND changes_1.state <> 'merged'`,
        part,
        askedAt,
      ),
    );

  const writeVersions = (all: NonNullable<Refreshed["versions"]>, askedAt: number) =>
    inParts(
      [...all].map(([repository, versions]) =>
        JSON.stringify({ repository, versions: versions ?? null }),
      ),
    ).map((part) =>
      ask(
        `INSERT INTO versions_1 (place, repository, versions, askedAt)
        SELECT ?1, value ->> '$.repository', NULLIF(value -> '$.versions', 'null'), ?3
        FROM json_each(?2) WHERE true
        ON CONFLICT (place, repository) DO UPDATE SET versions = excluded.versions,
          askedAt = excluded.askedAt
        WHERE excluded.askedAt >= versions_1.askedAt
          AND excluded.versions IS NOT versions_1.versions`,
        part,
        askedAt,
      ),
    );

  return {
    async read() {
      const [files, states] = await run([
        ask("SELECT revision, documents FROM files_1 WHERE place = ?1"),
        ask("SELECT triedAt, readAt, movedAt, works FROM state_1 WHERE place = ?1"),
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
      const found = await rows<{ change: string }>(
        ask(
          `SELECT change FROM (
            SELECT * FROM changes_1 WHERE place = ?1 ORDER BY at DESC, number DESC, id DESC LIMIT ?6
          )
          WHERE (person = ?2 OR project IN (SELECT value FROM json_each(?3)))
            AND (repository IS NULL OR repository COLLATE NOCASE IN (SELECT value FROM json_each(?4)))
          ORDER BY at DESC, number DESC, id DESC LIMIT ?5`,
          by,
          JSON.stringify(projects),
          JSON.stringify(repositories),
          last,
          lastListed,
        ),
      );
      return found.map(({ change }) => JSON.parse(change) as Change);
    },
    async versions(repositories) {
      const found = await rows<{ repository: string; versions: string | null }>(
        ask(
          `SELECT repository, versions FROM versions_1
          WHERE place = ?1 AND repository IN (SELECT value FROM json_each(?2))`,
          JSON.stringify(repositories),
        ),
      );
      return new Map(
        found.map(({ repository, versions }) => [
          repository,
          versions === null ? undefined : (JSON.parse(versions) as Versions),
        ]),
      );
    },
    async before() {
      const [files, waiting] = await run([
        ask("SELECT revision, repositories FROM files_1 WHERE place = ?1"),
        ask("SELECT id FROM changes_1 WHERE place = ?1 AND state = 'checking'"),
      ]);
      const [file] = (files?.results ?? []) as { revision: string; repositories: string }[];
      return {
        ...(file && { revision: file.revision }),
        repositories: file ? (JSON.parse(file.repositories) as string[]) : [],
        waiting: ((waiting?.results ?? []) as { id: string }[]).map(({ id }) => id),
      };
    },
    claim: (now, pause) =>
      changed(
        ask(
          `INSERT INTO state_1 (place, triedAt) VALUES (?1, ?2)
          ON CONFLICT (place) DO UPDATE SET triedAt = excluded.triedAt
          WHERE state_1.triedAt <= ?3`,
          now,
          now - pause,
        ),
      ),
    async mayPress(person, hour, most) {
      const [, found] = await run([
        ask("DELETE FROM presses_1 WHERE place = ?1 AND hour < ?2", hour),
        ask(
          `INSERT INTO presses_1 (place, person, hour, count) VALUES (?1, ?2, ?3, 1)
          ON CONFLICT (place, person, hour) DO UPDATE SET count = count + 1 WHERE count < ?4`,
          person,
          hour,
          most,
        ),
      ]);
      return found?.meta.changes === 1;
    },
    async keepSaved(saved, now) {
      await run([
        ...writeChanges([saved], now),
        ask("UPDATE state_1 SET movedAt = ?2 WHERE place = ?1", now),
      ]);
    },
    async keepVersions(versions, askedAt) {
      if (versions && versions.size > 0) await run(writeVersions(versions, askedAt));
    },
    async keep({ askedAt, works, isMoving, files, changes, gone, versions }) {
      await run([
        ...(files ? [writeFiles(files)] : []),
        ...writeChanges(changes, askedAt),
        ...(gone.length > 0
          ? [
              ask(
                `DELETE FROM changes_1
                WHERE place = ?1 AND id IN (SELECT value FROM json_each(?2))`,
                JSON.stringify(gone),
              ),
            ]
          : []),
        ...(versions ? writeVersions(versions, askedAt) : []),
        ask(
          `INSERT INTO state_1 (place, triedAt, readAt, movedAt, works) VALUES (?1, ?2, ?2, ?3, ?4)
          ON CONFLICT (place) DO UPDATE SET triedAt = MAX(state_1.triedAt, excluded.triedAt),
            readAt = excluded.readAt, works = excluded.works,
            movedAt = CASE WHEN state_1.movedAt > excluded.readAt THEN state_1.movedAt
              ELSE excluded.movedAt END
          WHERE excluded.readAt >= state_1.readAt`,
          askedAt,
          isMoving ? askedAt : 0,
          works ? 1 : 0,
        ),
      ]);
    },
  };
}
