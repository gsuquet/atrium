import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Database, Statement } from "../database.ts";

interface Bound extends Statement {
  query: string;
  values: unknown[];
}

const bound = (query: string, values: unknown[] = []): Bound => ({
  query,
  values,
  bind: (...given) => bound(query, given),
});

export function exampleDatabase() {
  const database = new DatabaseSync(":memory:");
  const counts = { batches: 0 };
  let isAway = false;

  function run({ query, values }: Bound) {
    const statement = database.prepare(query);
    const results = statement.all(...(values as SQLInputValue[]));
    const { changes } = database.prepare("SELECT changes() AS changes").get() ?? {};
    return { results, meta: { changes: Number(changes) } };
  }

  const kept: Database = {
    prepare: (query) => bound(query),
    async batch(statements) {
      counts.batches += 1;
      if (isAway) throw new Error("The database is away");
      database.exec("BEGIN");
      try {
        const found = (statements as Bound[]).map(run);
        database.exec("COMMIT");
        return found;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return {
    kept,
    counts,
    goAway: () => {
      isAway = true;
    },
    comeBack: () => {
      isAway = false;
    },
  };
}
