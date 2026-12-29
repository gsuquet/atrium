import { appliedBy, type Job } from "./applied.ts";
import { type Connection, connectTo } from "./client.ts";
import { createCode, type Setting } from "./code.ts";
import { visitorOf } from "./sign-in.ts";

export { type App, type KeptKeys, keyOf } from "./app.ts";
export { isKey, type Told } from "./client.ts";

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export function createGitHub({
  repository,
  pause = wait,
  now = Date.now,
  alone = false,
  tokenToWrite,
  ...connection
}: Connection & { repository: string; tokenToWrite?: Connection["token"] } & Partial<
    Pick<Setting, "pause" | "now" | "alone">
  >) {
  const ask = connectTo(connection);
  const askToWrite = tokenToWrite ? connectTo({ ...connection, token: tokenToWrite }) : ask;
  return {
    code: createCode({ ask, askToWrite, repository, pause, now, alone, tell: connection.tell }),
    appliedBy: (job: Job) => appliedBy(ask, repository, job),
    visitor: () => visitorOf(ask, repository),
  };
}
