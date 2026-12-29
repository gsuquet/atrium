import { type Connection, connectTo } from "./client.ts";
import { createCode, type Setting } from "./code.ts";
import { visitorOf } from "./sign-in.ts";

export { type App, type KeptKeys, keyOf } from "./app.ts";
export type { Told } from "./client.ts";

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export function createGitHub({
  repository,
  pause = wait,
  now = Date.now,
  alone = false,
  ...connection
}: Connection & { repository: string } & Partial<Pick<Setting, "pause" | "now" | "alone">>) {
  const ask = connectTo(connection);
  return {
    code: createCode({ ask, repository, pause, now, alone, tell: connection.tell }),
    visitor: () => visitorOf(ask, repository),
  };
}
