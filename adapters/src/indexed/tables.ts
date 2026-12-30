import type { Database, Statement } from "../database.ts";
import type { Tell } from "../told.ts";

export function openTables({
  database,
  place,
  tables,
  tell,
}: {
  database: Database;
  place: string;
  tables: readonly string[];
  tell: Tell | undefined;
}) {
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

  const claimIn = (table: string) => async (now: number, pause: number) => {
    const [found] = await run([
      ask(
        `INSERT INTO ${table} (place, triedAt) VALUES (?1, ?2)
        ON CONFLICT (place) DO UPDATE SET triedAt = excluded.triedAt
        WHERE ${table}.triedAt <= ?3`,
        now,
        now - pause,
      ),
    ]);
    return found?.meta.changes === 1;
  };

  return { ask, run, claimIn };
}
