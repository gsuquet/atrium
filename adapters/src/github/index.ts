import { type Connection, connectTo, GitHubFault } from "./client.ts";
import { createCode, type Setting } from "./code.ts";

export type { Told } from "./client.ts";

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export function createGitHub({
  repository,
  pause = wait,
  now = Date.now,
  ...connection
}: Connection & { repository: string } & Partial<Pick<Setting, "pause" | "now">>) {
  const ask = connectTo(connection);
  return {
    code: createCode({ ask, repository, pause, now, tell: connection.tell }),
    async person(): Promise<string | undefined> {
      try {
        const { viewer } = await ask<{ viewer: { login: string } }>(
          "sign in",
          "query { viewer { login } }",
        );
        return viewer.login;
      } catch (error) {
        if (error instanceof GitHubFault && error.type === "UNAUTHORIZED") return undefined;
        throw error;
      }
    },
  };
}
