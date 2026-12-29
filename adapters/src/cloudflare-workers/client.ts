export interface Told {
  doing: string;
  milliseconds: number;
  fault?: string;
}

export interface Connection {
  account: string;
  token: string;
  fetch?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
  tell?: ((told: Told) => void) | undefined;
  patience?: number;
}

export type Ask = <Data>(doing: string, path: string) => Promise<Data | undefined>;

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
  async function ask<Data>(path: string): Promise<Data | undefined> {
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
    return (result ?? undefined) as Data | undefined;
  }

  return async (doing, path) => {
    const start = performance.now();
    const passed = () => Math.round(performance.now() - start);
    try {
      const found = await ask<never>(path);
      tell?.({ doing, milliseconds: passed() });
      return found;
    } catch (error) {
      tell?.({ doing, milliseconds: passed(), fault: String((error as Error).message) });
      throw error;
    }
  };
}
