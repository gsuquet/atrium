interface Look {
  ask: (path: string) => Promise<Response>;
  version: string;
  pause: () => Promise<void>;
  now: () => number;
  patience: number;
}

export function requestTo(path: string, env: NodeJS.ProcessEnv, init: RequestInit = {}): Request {
  const { ATRIUM_URL, ACCESS_CLIENT_ID: id, ACCESS_CLIENT_SECRET: secret } = env;
  const headers = new Headers(init.headers);
  if (id && secret) {
    headers.set("CF-Access-Client-Id", id);
    headers.set("CF-Access-Client-Secret", secret);
  }
  return new Request(new URL(path, ATRIUM_URL), { ...init, headers, redirect: "manual" });
}

export function versionIn(said: string): string {
  const version = /Current Version ID: ([\w-]+)/.exec(said)?.[1];
  if (!version) throw new Error("Wrangler gave no version");
  return version;
}

async function whyNotYet({ ask, version }: Look): Promise<string | undefined> {
  for (const path of ["/api/v1/status", "/"]) {
    const answer = await ask(path);
    await answer.body?.cancel();
    const found = answer.headers.get("Atrium-Version");
    const asksForSignIn = answer.status === 401 && found === version;
    if (!answer.ok && !asksForSignIn) return `${path} answered ${answer.status}`;
    if (path !== "/" && found !== version) return `${path} still answers from version ${found}`;
  }
  return undefined;
}

export async function whyNotLive(look: Look): Promise<string | undefined> {
  const end = look.now() + look.patience;
  while (true) {
    const why = await whyNotYet(look).catch((error: unknown) => String(error));
    if (!why || look.now() >= end) return why;
    await look.pause();
  }
}
