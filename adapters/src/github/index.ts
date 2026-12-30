import { appliedBy, type Job } from "./applied.ts";
import { type Connection, connectTo, connectToMany, postTo } from "./client.ts";
import { createCode, type Setting } from "./code.ts";
import { createComponents } from "./components.ts";
import { visitorOf } from "./sign-in.ts";

export type { Told } from "../told.ts";
export { type App, type KeptKeys, keysOf } from "./app.ts";
export { isKey } from "./client.ts";

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export interface ComponentKeys {
  token: Connection["token"];
  tokenToWriteIn(address: string): Connection["token"];
}

export function createGitHub({
  repository,
  pause = wait,
  now = Date.now,
  alone = false,
  tokenToWrite,
  components: keys,
  ...connection
}: Connection & {
  repository: string;
  tokenToWrite?: Connection["token"];
  components?: ComponentKeys;
} & Partial<Pick<Setting, "pause" | "now" | "alone">>) {
  const { tell } = connection;
  const ask = connectTo(connection);
  const askToWrite = tokenToWrite ? connectTo({ ...connection, token: tokenToWrite }) : ask;
  const reading = keys && { ...connection, token: keys.token };
  const components =
    reading &&
    createComponents({
      ask: connectTo(reading),
      askMany: connectToMany(reading),
      writingIn(address) {
        const writing = { ...connection, token: keys.tokenToWriteIn(address) };
        return { ask: connectTo(writing), post: postTo(writing) };
      },
      except: repository,
      pause,
      now,
      tell,
      alone,
    });
  return {
    ...createCode({ ask, askToWrite, repository, pause, now, alone, tell, components }),
    appliedBy: (job: Job) => appliedBy(ask, repository, job),
    visitor: () => visitorOf(ask, repository),
  };
}
