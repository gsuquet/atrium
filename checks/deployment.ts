interface Look {
  ask: (path: string) => Promise<Response>;
  version: string;
  pause: () => Promise<void>;
  now: () => number;
  patience: number;
}

export function passOf({
  ACCESS_CLIENT_ID: id,
  ACCESS_CLIENT_SECRET: secret,
}: NodeJS.ProcessEnv): Record<string, string> {
  return id && secret ? { "CF-Access-Client-Id": id, "CF-Access-Client-Secret": secret } : {};
}

export function deploymentIn(report: string): { address: string; version: string } {
  const lines = report.split("\n").filter(Boolean);
  const deployed = lines.map((line) => JSON.parse(line)).find(({ type }) => type === "deploy");
  const address = /[\w.-]+\.workers\.dev/.exec(deployed?.targets?.join(" ") ?? "")?.[0];
  const version = deployed?.version_id;
  if (!address || !version) throw new Error("Wrangler gave no version or no workers.dev address");
  return { address: `https://${address}`, version };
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
