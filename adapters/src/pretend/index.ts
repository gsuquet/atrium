import type { Adapter, Adapters, MergedChange, Progress, Who } from "@atrium/core";
import { type PretendStart, pretendCode } from "./code.ts";
import { documents, people, versions } from "./example.ts";
import { type People, pretendSignIn } from "./sign-in.ts";

const adapter: Adapter = { tool: "pretend", works: async () => true };

interface Pace {
  step: number;
  clock: () => number;
}

function progressAt({ step, clock }: Pace, { at }: MergedChange): Progress {
  const merged = Date.parse(at);
  const passed = clock() - merged;
  if (passed < step) return { state: "building" };
  if (passed < 2 * step) return { state: "starting" };
  return { state: "works", at: new Date(merged + 2 * step).toISOString() };
}

export function createPretend({
  pace = { step: 0, clock: Date.now },
  people: known = people,
  ...start
}: Partial<PretendStart> & { pace?: Pace; people?: People } = {}) {
  const { code, finishChecks } = pretendCode({ documents, versions, checks: "pass", ...start });
  const delivered = new Map<string, Progress>();
  const adapters: Adapters = {
    code,
    runtime: adapter,
    delivery: {
      ...adapter,
      progress: async (changes) =>
        new Map(
          changes.map((change) => [
            change.id,
            delivered.get(change.id) ??
              (pace.step === 0 ? { state: "works", at: change.at } : progressAt(pace, change)),
          ]),
        ),
    },
    "sign-in": pretendSignIn(known),
    secrets: adapter,
    signals: adapter,
    cost: adapter,
  };
  const deliver = (id: string, progress: Progress) => void delivered.set(id, progress);
  return { adapters, finishChecks, deliver };
}

const watchable = 3000;
const mostChanges = 200;

export function openPretend(name = "sam") {
  const who: Who = { name, agent: false };
  let saves = 0;
  const fresh = (): Adapters => {
    const { adapters } = createPretend({ pace: { step: watchable, clock: Date.now } });
    const { code } = adapters;
    const save: typeof code.save = (proposal) => {
      saves += 1;
      return code.save(proposal);
    };
    return { ...adapters, code: { ...code, save } };
  };
  let adapters = fresh();
  return () => {
    if (saves >= mostChanges) {
      adapters = fresh();
      saves = 0;
    }
    return { adapters, who };
  };
}
