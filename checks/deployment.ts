interface Look {
  ask: (path: string) => Promise<Response>;
  version: string;
  pause: () => Promise<void>;
  tries: number;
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
    if (!answer.ok) return `${path} answered ${answer.status}`;
    const found = answer.headers.get("Atrium-Version");
    if (path !== "/" && found !== version) return `${path} still answers from version ${found}`;
  }
  return undefined;
}

export async function whyNotLive(look: Look): Promise<string | undefined> {
  let why: string | undefined;
  for (let turn = 0; turn < look.tries; turn += 1) {
    if (turn > 0) await look.pause();
    why = await whyNotYet(look).catch((error: unknown) => String(error));
    if (!why) return undefined;
  }
  return why;
}
