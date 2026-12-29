import type { Adapter, Adapters, Progress } from "@atrium/core";
import { type PretendStart, pretendCode } from "./code.ts";
import { documents, versions } from "./example.ts";

const adapter: Adapter = { tool: "pretend", works: async () => true };

export function createPretend(start: Partial<PretendStart> = {}) {
  const { code, finishChecks } = pretendCode({ documents, versions, checks: "pass", ...start });
  const delivered = new Map<string, Progress>();
  const adapters: Adapters = {
    code,
    runtime: adapter,
    delivery: {
      ...adapter,
      progress: async (changes) =>
        new Map(
          changes.map(({ id, at }) => [id, delivered.get(id) ?? { state: "works", at }] as const),
        ),
    },
    "sign-in": adapter,
    secrets: adapter,
    signals: adapter,
    cost: adapter,
  };
  const deliver = (id: string, progress: Progress) => void delivered.set(id, progress);
  return { adapters, finishChecks, deliver };
}

export const pretend: Adapters = createPretend().adapters;
