import type { Documents } from "./documents.ts";
import { documents, groups } from "./example.test-support.ts";
import type {
  Adapter,
  Adapters,
  Change,
  ChangeState,
  Code,
  Pressed,
  Progress,
  Proposal,
  Saved,
} from "./ports.ts";

const working: Adapter = { tool: "a tool", works: async () => true };

export const noAnswer = async () => {
  throw new Error("no answer");
};

export const pressed: Pressed = {
  path: "retire",
  answers: { what: "storefront" },
  by: "lea",
  at: "2026-12-29T12:00:00Z",
  project: "shop",
  things: ["storefront"],
  summary: "Retire storefront",
  steps: ["Its place is freed", "storefront stops"],
  done: { title: "storefront is retired", rows: [] },
  stays: "storefront goes on running",
  undo: { text: "Bring it back", path: "bring", answers: { what: "storefront" } },
};

export const change = (state: ChangeState, more: Partial<Pressed> = {}, id = "1"): Change => ({
  id,
  pressed: { ...pressed, ...more },
  ...state,
});

interface Tools {
  documents?: Documents;
  changes?: Change[];
  progress?: Record<string, Progress>;
  saves?: Saved[];
}

export function tools({
  documents: held = documents(),
  changes = [],
  progress = {},
  saves = [{ id: "1" }],
}: Tools = {}) {
  const saved: Proposal[] = [];
  const listed: Parameters<Code["changes"]>[0][] = [];
  const answers = [...saves];
  const adapters: Adapters = {
    code: {
      ...working,
      tool: "The code tool",
      read: async () => ({ revision: "r1", documents: held }),
      versions: async () => new Map(),
      save: async (proposal) => {
        saved.push(proposal);
        return answers.shift() ?? "moved";
      },
      change: async (id) => changes.find((one) => one.id === id),
      changes: async (asked) => {
        listed.push(asked);
        return changes;
      },
    },
    delivery: { ...working, progress: async () => new Map(Object.entries(progress)) },
    runtime: working,
    "sign-in": {
      ...working,
      tool: "The sign-in tool",
      groupsOf: async (who) => groups[who],
      confirms: async () => "yes",
    },
    secrets: working,
    signals: working,
    cost: working,
  };
  return { adapters, saved, listed };
}
