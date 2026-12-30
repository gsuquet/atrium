import { type Tell, timed } from "../told.ts";

export interface Connection {
  account: string;
  token: string;
  fetch?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
  tell?: Tell | undefined;
  patience?: number;
}

export type Ask = <Data>(
  doing: string,
  path: string,
  read: (result: unknown) => Data,
) => Promise<Data | undefined>;

export function listOf<One>(found: unknown): One[] {
  if (!Array.isArray(found)) throw new Error("Cloudflare gave no list");
  return found;
}

interface Answer {
  success?: boolean;
  result?: unknown;
}

export function connectTo({
  account,
  token,
  fetch = (url, init) => globalThis.fetch(url, init),
  tell,
  patience = 10_000,
}: Connection): Ask {
  async function ask(path: string): Promise<{ result: unknown } | undefined> {
    if (account === "") throw new Error("Atrium has no account for Cloudflare");
    if (token === "") throw new Error("Atrium has no key for Cloudflare");
    if (!/^[\w.-]+$/.test(token)) throw new Error("The key of Cloudflare cannot be read");
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/${path}`,
      {
        headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(patience),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404) return undefined;
      throw new Error(`Cloudflare answered ${response.status}`);
    }
    const { success, result } = (await response.json()) as Answer;
    if (success !== true) throw new Error("Cloudflare gave no result");
    return { result };
  }

  return (doing, path, read) =>
    timed(tell, doing, async () => {
      const answer = await ask(path);
      return answer && read(answer.result);
    });
}
