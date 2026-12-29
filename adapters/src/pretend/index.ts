import type { Adapter, Adapters, Progress } from "@atrium/core";
import { type PretendStart, pretendCode } from "./code.ts";
import { documents, versions } from "./example.ts";

interface Start extends PretendStart {
  progress: Progress;
}

const adapter: Adapter = { tool: "pretend", works: async () => true };

export function createPretend(start: Partial<Start> = {}) {
  const { code, finishChecks } = pretendCode({ documents, versions, checks: "pass", ...start });
  const progress = start.progress ?? { state: "works" };
  const adapters: Adapters = {
    code,
    runtime: adapter,
    delivery: {
      ...adapter,
      progress: async (changes) => new Map(changes.map(({ id }) => [id, progress])),
    },
    "sign-in": adapter,
    secrets: adapter,
    signals: adapter,
    cost: adapter,
  };
  return { adapters, finishChecks };
}

export const pretend: Adapters = createPretend().adapters;
