interface Asked {
  ask: (path: string, init: RequestInit) => Promise<Response>;
  key: string;
  name: string;
}

interface Part {
  part: string;
  milliseconds: number;
}

const partsIn = (header: string | null): Part[] =>
  [...(header ?? "").matchAll(/([\w-]+);dur=(\d+)/g)].map(([, part = "", milliseconds]) => ({
    part,
    milliseconds: Number(milliseconds),
  }));

export async function timeCommit({ ask, key, name }: Asked) {
  const answers = { name, audience: "me", need: "nothing", home: "no" };
  const post = async (step: string, body: object) => {
    const answer = await ask(`/api/v1/paths/project/${step}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await answer.text();
    if (!answer.ok) throw new Error(`Atrium answered ${answer.status}: ${text}`);
    return { found: JSON.parse(text), timing: answer.headers.get("Server-Timing") };
  };

  const timed = async (step: string, body: object) => {
    const start = performance.now();
    const answer = await post(step, body);
    return { ...answer, milliseconds: Math.round(performance.now() - start) };
  };

  const { found: preparation, milliseconds: first } = await timed("prepare", { answers });
  if (preparation.state !== "ready") {
    throw new Error(`Atrium is not ready: ${JSON.stringify(preparation, null, 2)}`);
  }
  const { found, timing, milliseconds } = await timed("press", { answers, seen: preparation.seen });
  if (found.outcome !== "saved") {
    throw new Error(`Atrium did not save it: ${JSON.stringify(found, null, 2)}`);
  }
  const parts = partsIn(timing);
  if (parts.length === 0) throw new Error("The key got lost: only the pretend tools answered");
  return { run: String(found.run), first, parts, milliseconds };
}
