import {
  componentsServed,
  type Delivery,
  type MergedChange,
  type Progress,
  startsComponents,
} from "@atrium/core";
import type { Database } from "../database.ts";
import type { Tell } from "../told.ts";
import type { FoundChange } from "./d1.ts";
import { openTables } from "./tables.ts";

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
  const { ask, run, claimIn } = openTables({ database, place, tables: [table], tell });

  async function read(): Promise<Delivered> {
    const [found] = await run([
      ask("SELECT askedAt, works, told FROM delivery_1 WHERE place = ?1"),
    ]);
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
      const [{ told }, [list]] = await Promise.all([
        read(),
        run([ask("SELECT changes FROM lists_1 WHERE place = ?1")]),
      ]);
      const [row] = (list?.results ?? []) as { changes: string }[];
      const listed: FoundChange[] = row ? JSON.parse(row.changes) : [];
      return {
        told,
        merged: listed.flatMap(({ change }) => (change.state === "merged" ? [change] : [])),
      };
    },
    claim: claimIn("delivery_1"),
    async keep({ told, works, askedAt }) {
      await run([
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
const mostTold = 500;

const isMoving = ({ state }: Progress) => state === "building" || state === "starting";

const replaces = (later: MergedChange, { pressed }: MergedChange) =>
  later.repository === undefined &&
  later.pressed.project === pressed.project &&
  pressed.things.every((thing) => later.pressed.things.includes(thing));

const retires = ({ pressed: later }: MergedChange, { pressed }: MergedChange) =>
  later.path === "retire" &&
  startsComponents(pressed) &&
  componentsServed(pressed.things).every((name) => componentsServed(later.things).includes(name));

export function createIndexedDelivery({ source, kept, behind, now = Date.now }: DeliverySetting) {
  async function refresh(): Promise<void> {
    const askedAt = now();
    const { told, merged } = await kept.before();
    const changes = merged.filter((change, index) => {
      const progress = told.get(change.id)?.progress;
      if (progress?.state === "works") return false;
      if (change.repository === undefined) {
        const isFailed = progress?.state === "failed";
        return !isFailed || !merged.slice(0, index).some((later) => replaces(later, change));
      }
      const isNew = told.size === 0 || askedAt - Date.parse(change.at) <= askedFor;
      return isNew || (progress !== undefined && isMoving(progress));
    });
    const [works, found] = await Promise.all([
      source.works().catch(() => false),
      changes.length > 0
        ? source.progress(changes).catch(() => new Map<string, Progress>())
        : new Map<string, Progress>(),
    ]);
    const progressOf = ({ id }: MergedChange) => found.get(id) ?? told.get(id)?.progress;
    const settled = (change: MergedChange): Progress | undefined => {
      const progress = found.get(change.id);
      const known = progressOf(change);
      if (known && !isMoving(known)) return progress;
      const after = merged.slice(0, merged.indexOf(change));
      const end = after.find(
        (later) => retires(later, change) && progressOf(later)?.state === "works",
      );
      return end ? progressOf(end) : progress;
    };
    const news = changes.toReversed().flatMap((change) => {
      const { id } = change;
      const progress = settled(change);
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
