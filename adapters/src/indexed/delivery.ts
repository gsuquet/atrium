import type { Delivery, MergedChange, Progress } from "@atrium/core";
import type { Database, Statement } from "../database.ts";
import type { FoundChange, Tell } from "./d1.ts";

type Told = ReadonlyMap<string, { progress: Progress; toldAt: number }>;

interface Delivered {
  told: Told;
  works: boolean;
  askedAt: number;
}

export interface KeptDelivery {
  read(): Promise<Delivered>;
  before(): Promise<{ told: Told; merged: MergedChange[] }>;
  claim(now: number, pause: number): Promise<boolean>;
  keep(delivered: Delivered): Promise<void>;
}

const table = `CREATE TABLE IF NOT EXISTS delivery_1 (
  place TEXT PRIMARY KEY, triedAt INTEGER NOT NULL, askedAt INTEGER NOT NULL DEFAULT 0,
  works INTEGER NOT NULL DEFAULT 0, told TEXT NOT NULL DEFAULT '[]'
) WITHOUT ROWID`;

export function keptDeliveryInD1(database: Database, place: string, tell?: Tell): KeptDelivery {
  const ask = (query: string, ...values: unknown[]) =>
    database.prepare(query).bind(place, ...values);

  async function run(statement: Statement) {
    try {
      const [found] = await database.batch([statement]).catch(async (error: unknown) => {
        if (!/no such table: delivery_1/.test(String(error))) throw error;
        await database.batch([database.prepare(table)]);
        return database.batch([statement]);
      });
      return found;
    } catch (error) {
      tell?.({ doing: "index", milliseconds: 0, fault: String(error) });
      throw error;
    }
  }

  async function read(): Promise<Delivered> {
    const found = await run(ask("SELECT askedAt, works, told FROM delivery_1 WHERE place = ?1"));
    const [row] = (found?.results ?? []) as { askedAt: number; works: number; told: string }[];
    return {
      told: new Map(row ? JSON.parse(row.told) : []),
      works: row?.works === 1,
      askedAt: row?.askedAt ?? 0,
    };
  }

  return {
    read,
    async before() {
      const [{ told }, list] = await Promise.all([
        read(),
        run(ask("SELECT changes FROM lists_1 WHERE place = ?1")),
      ]);
      const [row] = (list?.results ?? []) as { changes: string }[];
      const listed: FoundChange[] = row ? JSON.parse(row.changes) : [];
      return {
        told,
        merged: listed.flatMap(({ change }) => (change.state === "merged" ? [change] : [])),
      };
    },
    async claim(now, pause) {
      const found = await run(
        ask(
          `INSERT INTO delivery_1 (place, triedAt) VALUES (?1, ?2)
          ON CONFLICT (place) DO UPDATE SET triedAt = excluded.triedAt
          WHERE delivery_1.triedAt <= ?3`,
          now,
          now - pause,
        ),
      );
      return found?.meta.changes === 1;
    },
    async keep({ told, works, askedAt }) {
      await run(
        ask(
          `INSERT INTO delivery_1 (place, triedAt, askedAt, works, told)
          VALUES (?1, ?2, ?2, ?3, ?4)
          ON CONFLICT (place) DO UPDATE SET askedAt = excluded.askedAt, works = excluded.works,
            told = excluded.told, triedAt = MAX(delivery_1.triedAt, excluded.triedAt)
          WHERE excluded.askedAt >= delivery_1.askedAt`,
          askedAt,
          works ? 1 : 0,
          JSON.stringify([...told]),
        ),
      );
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
const mostTold = 500;

const isMoving = ({ state }: Progress) => state === "building" || state === "starting";

export function createIndexedDelivery({ source, kept, behind, now = Date.now }: DeliverySetting) {
  async function refresh(): Promise<void> {
    const askedAt = now();
    const { told, merged } = await kept.before();
    const changes = merged.filter(
      ({ id, at }) =>
        told.get(id)?.progress.state !== "works" &&
        (told.size === 0 || askedAt - Date.parse(at) <= askedFor),
    );
    const [works, found] = await Promise.all([
      source.works().catch(() => false),
      changes.length > 0
        ? source.progress(changes).catch(() => new Map<string, Progress>())
        : new Map<string, Progress>(),
    ]);
    const news = changes.toReversed().flatMap(({ id }) => {
      const progress = found.get(id);
      return progress ? [[id, { progress, toldAt: askedAt }] as const] : [];
    });
    const all = [...new Map([...told, ...news])].slice(-mostTold);
    await kept.keep({ told: new Map(all), works, askedAt });
  }

  const delivery: Delivery = {
    tool: source.tool,
    async works() {
      const { works, askedAt } = await kept.read();
      return works && now() - askedAt < trustedFor;
    },
    async progress(changes) {
      if (changes.length === 0) return new Map();
      const { told } = await kept.read();
      const known = new Map(
        changes.flatMap(({ id }) => {
          const one = told.get(id);
          const isTrusted = one && (!isMoving(one.progress) || now() - one.toldAt < trustedFor);
          return isTrusted ? [[id, one.progress] as const] : [];
        }),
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
