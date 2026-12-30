import type { KeptPasskeys, Passkey } from "./index.ts";

interface Statement {
  bind(...values: unknown[]): Statement;
}

export interface Database {
  prepare(query: string): Statement;
  batch(statements: Statement[]): Promise<{ results: unknown[]; meta: { changes?: number } }[]>;
}

const table = `CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY, person TEXT NOT NULL, algorithm INTEGER NOT NULL, key TEXT NOT NULL,
  addedAt TEXT NOT NULL
)`;

export function keptInD1(database: Database): KeptPasskeys {
  async function run(query: string, ...values: unknown[]) {
    const [, found] = await database.batch([
      database.prepare(table),
      database.prepare(query).bind(...values),
    ]);
    if (!found) throw new Error("The database gave no answer");
    return found;
  }

  return {
    async of(person) {
      const query = "SELECT id, algorithm, key, addedAt FROM passkeys WHERE person = ?";
      return (await run(`${query} ORDER BY addedAt`, person)).results as Passkey[];
    },
    async add(person, { id, algorithm, key, addedAt }, { onlyAsFirst }) {
      const { meta } = await run(
        `INSERT INTO passkeys (id, person, algorithm, key, addedAt)
        SELECT ?1, ?2, ?3, ?4, ?5
        WHERE NOT ?6 OR NOT EXISTS (SELECT 1 FROM passkeys WHERE person = ?2)
        ON CONFLICT DO NOTHING`,
        id,
        person,
        algorithm,
        key,
        addedAt,
        onlyAsFirst ? 1 : 0,
      );
      return meta.changes === 1;
    },
  };
}
