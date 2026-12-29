export interface Statement {
  bind(...values: unknown[]): Statement;
}

export interface Database {
  prepare(query: string): Statement;
  batch(statements: Statement[]): Promise<{ results: unknown[]; meta: { changes?: number } }[]>;
}
