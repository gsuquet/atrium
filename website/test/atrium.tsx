import { createPretend } from "@atrium/adapters/pretend";
import type { Answers, PathId } from "@atrium/core";
import { afterEach, expect, vi } from "vitest";
import { createApp } from "../../api/src/app.ts";
import { App } from "../src/App.tsx";
import { go } from "../src/router.ts";
import { open } from "../src/testing.ts";

export { find, key, press, pressable, texts } from "../src/testing.ts";

type Start = NonNullable<Parameters<typeof createPretend>[0]>;

export function atrium({ person = "lea", ...start }: Start & { person?: string } = {}) {
  const pretend = createPretend(start);
  const api = createApp(() => ({
    adapters: pretend.adapters,
    who: { name: person, agent: false },
  }));
  const connection = { works: true };
  const ask = async (address: string, init?: RequestInit) => {
    const answer = await api.request(address, init);
    return answer.ok || answer.status === 409 ? answer.json() : undefined;
  };
  const send = (address: string, body: object) =>
    ask(address, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  async function walk(path: PathId, answers: Answers): Promise<string> {
    const { seen, shown } = await send(`/api/v1/paths/${path}/prepare`, { answers });
    const { run } = await send(`/api/v1/paths/${path}/press`, {
      answers,
      seen,
      ...(shown?.toType ? { typed: shown.toType } : {}),
    });
    return run;
  }

  function visit(address: string): HTMLElement {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (asked: string, init?: RequestInit) =>
        connection.works ? api.request(asked, init) : new Response(null, { status: 503 }),
      ),
    );
    vi.stubGlobal("scrollTo", vi.fn());
    go(address, { replace: true });
    return open(() => <App />);
  }

  return { ...pretend, api, connection, walk, visit };
}

export const see = (root: ParentNode, ...words: string[]) =>
  vi.waitFor(() => {
    for (const word of words) expect(root.textContent).toContain(word);
  });

export const isAt = (address: string) =>
  vi.waitFor(() => expect(`${location.pathname}${location.search}`).toBe(address));

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});
