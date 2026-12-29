import type { Delivery, MergedChange, Progress } from "@atrium/core";
import type { Database, Statement } from "../database.ts";
import type { Tell } from "./d1.ts";

interface Told {
  id: string;
  progress: Progress;
}

export interface KeptDelivery {
  told(
    ids: readonly string[],
  ): Promise<{ told: (Told & { toldAt: number })[]; works: boolean; triedAt: number }>;
  unfinished(since: string): Promise<MergedChange[]>;
  claim(now: number, pause: number): Promise<boolean>;
  keep(found: { told: readonly Told[]; works: boolean; askedAt: number }): Promise<void>;
}

const tables = [
  `CREATE TABLE IF NOT EXISTS delivered_1 (
    place TEXT NOT NULL, id TEXT NOT NULL, state TEXT NOT NULL, progress TEXT NOT NULL,
    toldAt INTEGER NOT NULL, PRIMARY KEY (place, id)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS delivery_1 (
    place TEXT PRIMARY KEY, triedAt INTEGER NOT NULL DEFAULT 0, works INTEGER NOT NULL DEFAULT 0
  ) WITHOUT ROWID`,
];

const mostUnfinished = 100;

export function keptDeliveryInD1(database: Database, place: string, tell?: Tell): KeptDelivery {
  const ask = (query: string, ...values: unknown[]) =>
    database.prepare(query).bind(place, ...values);

  async function run(statements: Statement[]) {
    try {
      return await database.batch(statements).catch(async (error: unknown) => {
        if (!/no such table: deliver/.test(String(error))) throw error;
        await database.batch(tables.map((table) => database.prepare(table)));
        return database.batch(statements);
      });
    } catch (error) {
      tell?.({ doing: "delivered", milliseconds: 0, fault: String(error) });
      throw error;
    }
  }

  return {
    async told(ids) {
      const [found, state] = await run([
        ask(
          `SELECT id, progress, toldAt FROM delivered_1
          WHERE place = ?1 AND id IN (SELECT value FROM json_each(?2))`,
          JSON.stringify(ids),
        ),
        ask("SELECT works, triedAt FROM delivery_1 WHERE place = ?1"),
      ]);
      const rows = (found?.results ?? []) as { id: string; progress: string; toldAt: number }[];
      const [row] = (state?.results ?? []) as { works: number; triedAt: number }[];
      return {
        told: rows.map((one) => ({ ...one, progress: JSON.parse(one.progress) as Progress })),
        works: row?.works === 1,
        triedAt: row?.triedAt ?? 0,
      };
    },
    async unfinished(since) {
      const [found] = await run([
        ask(
          `SELECT change FROM changes_1 WHERE place = ?1 AND state = 'merged' AND at >= ?2
            AND NOT EXISTS (
              SELECT 1 FROM delivered_1
              WHERE place = ?1 AND delivered_1.id = changes_1.id AND delivered_1.state = 'works'
            )
          ORDER BY at DESC LIMIT ?3`,
          since,
          mostUnfinished,
        ),
      ]);
      const rows = (found?.results ?? []) as { change: string }[];
      return rows.map(({ change }) => JSON.parse(change) as MergedChange);
    },
    async claim(now, pause) {
      const [found] = await run([
        ask(
          `INSERT INTO delivery_1 (place, triedAt) VALUES (?1, ?2)
          ON CONFLICT (place) DO UPDATE SET triedAt = excluded.triedAt
          WHERE delivery_1.triedAt <= ?3`,
          now,
          now - pause,
        ),
      ]);
      return found?.meta.changes === 1;
    },
    async keep({ told, works, askedAt }) {
      await run([
        ask(
          `INSERT INTO delivered_1 (place, id, state, progress, toldAt)
          SELECT ?1, value ->> '$.id', value ->> '$.progress.state', value -> '$.progress', ?3
          FROM json_each(?2) WHERE true
          ON CONFLICT (place, id) DO UPDATE SET state = excluded.state,
            progress = excluded.progress, toldAt = excluded.toldAt
          WHERE delivered_1.state <> 'works' AND excluded.toldAt >= delivered_1.toldAt
            AND (excluded.progress <> delivered_1.progress
              OR excluded.state IN ('building', 'starting'))`,
          JSON.stringify(told),
          askedAt,
        ),
        ask(
          `INSERT INTO delivery_1 (place, triedAt, works) VALUES (?1, ?2, ?3)
          ON CONFLICT (place) DO UPDATE SET works = excluded.works,
            triedAt = max(delivery_1.triedAt, excluded.triedAt)`,
          askedAt,
          works ? 1 : 0,
        ),
      ]);
    },
  };
}

export interface DeliverySetting {
  source: Delivery;
  kept: KeptDelivery;
  behind(): void;
  now?: () => number;
}

const minute = 60_000;
const day = 24 * 60 * minute;
const shortest = minute / 6;
const watchedClosely = 30 * minute;
const trustedFor = 15 * minute;
const askedFor = 7 * day;

const isMoving = ({ state }: Progress) => state === "building" || state === "starting";

export function createIndexedDelivery({ source, kept, behind, now = Date.now }: DeliverySetting) {
  async function refresh(): Promise<void> {
    const askedAt = now();
    const changes = await kept.unfinished(new Date(askedAt - askedFor).toISOString());
    const [works, found] = await Promise.all([
      source.works().catch(() => false),
      changes.length > 0
        ? source.progress(changes).catch(() => new Map<string, Progress>())
        : new Map<string, Progress>(),
    ]);
    const told = [...found].map(([id, progress]) => ({ id, progress }));
    await kept.keep({ told, works, askedAt });
  }

  const delivery: Delivery = {
    tool: source.tool,
    async works() {
      const { works, triedAt } = await kept.told([]);
      return works && now() - triedAt < trustedFor;
    },
    async progress(changes) {
      if (changes.length === 0) return new Map();
      const { told } = await kept.told(changes.map(({ id }) => id));
      const known = new Map(
        told
          .filter(({ progress, toldAt }) => !isMoving(progress) || now() - toldAt < trustedFor)
          .map(({ id, progress }) => [id, progress]),
      );
      const mayMove = changes.some(({ id, at }) => {
        const progress = known.get(id);
        return (!progress || isMoving(progress)) && now() - Date.parse(at) < watchedClosely;
      });
      if (mayMove) behind();
      return known;
    },
  };

  return {
    delivery,
    refresh,
    async catchUp(): Promise<void> {
      if (await kept.claim(now(), shortest)) await refresh();
    },
  };
}
