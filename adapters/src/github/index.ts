import { type Connection, connectTo, GitHubFault } from "./client.ts";
import { createCode, type Setting } from "./code.ts";

export { isKey, type Told } from "./client.ts";

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

const unknown: (string | undefined)[] = ["UNAUTHORIZED", "NOT_FOUND"];
const whoAsks = `query($owner: String!, $name: String!) {
  viewer { login }
  repository(owner: $owner, name: $name) { id }
}`;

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
        const [owner, name] = repository.split("/");
        const { viewer } = await ask<{ viewer: { login: string } }>("sign in", whoAsks, {
          owner,
          name,
        });
        return viewer.login;
      } catch (error) {
        if (error instanceof GitHubFault && unknown.includes(error.type)) return undefined;
        throw error;
      }
    },
  };
}
