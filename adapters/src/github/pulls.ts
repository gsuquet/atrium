import type { Change, ChangeState } from "@atrium/core";
import { pressedIn } from "./record.ts";

interface Check {
  name?: string;
  conclusion?: string | null;
  startedAt?: string | null;
  context?: string;
  state?: string;
  createdAt?: string;
}

export interface Pull {
  number: number;
  state: "OPEN" | "CLOSED" | "MERGED";
  body: string;
  headRefName: string;
  isCrossRepository: boolean;
  mergedAt: string | null;
  mergeCommit: { oid: string } | null;
  commits: { nodes: { commit: { message: string; parents: { nodes: { oid: string }[] } } }[] };
  statusCheckRollup: { contexts: { nodes: Check[] } } | null;
}

export interface Main {
  head: string;
  mustPass: readonly string[];
}

export const pull = `
  number state body headRefName isCrossRepository mergedAt mergeCommit { oid }
  commits(first: 1) { nodes { commit { message parents(first: 1) { nodes { oid } } } } }
  statusCheckRollup { contexts(first: 100) { nodes {
    ... on CheckRun { name conclusion startedAt }
    ... on StatusContext { context state createdAt }
  } } }`;

export const branchPrefix = "atrium/";
export const cameLate = "Another change came first, so Atrium closed this one.";

const fine = ["SUCCESS", "NEUTRAL", "SKIPPED"];
const waiting = ["PENDING", "EXPECTED"];

function failedCheck(checks: Check[], mustPass: readonly string[]): string | undefined {
  const startOf = ({ startedAt, createdAt }: Check) => startedAt ?? createdAt ?? "";
  const last = new Map<string, Check>();
  for (const check of checks) {
    const name = check.name ?? check.context ?? "";
    const other = last.get(name);
    if (!other || startOf(check) >= startOf(other)) last.set(name, check);
  }
  return mustPass.find((name) => {
    const { conclusion, state } = last.get(name) ?? {};
    const end = conclusion ?? state;
    return end && !fine.includes(end) && !waiting.includes(end);
  });
}

function stateOf(found: Pull, base: string | undefined, { head, mustPass }: Main): ChangeState {
  const { state, body, mergedAt, mergeCommit, statusCheckRollup } = found;
  if (state === "MERGED") {
    return { state: "merged", at: mergedAt ?? "", revision: mergeCommit?.oid ?? "" };
  }
  if (state === "CLOSED") {
    return { state: "stopped", because: body.includes(cameLate) ? "moved" : "closed" };
  }
  if (base !== head) return { state: "stopped", because: "moved" };
  const check = failedCheck(statusCheckRollup?.contexts.nodes ?? [], mustPass);
  return check ? { state: "stopped", because: "check", check } : { state: "checking" };
}

export function changeIn(found: Pull, main: Main): Change | undefined {
  if (found.isCrossRepository || !found.headRefName.startsWith(branchPrefix)) return undefined;
  const [first] = found.commits.nodes;
  const pressed = pressedIn(first?.commit.message ?? "");
  if (!pressed) return undefined;
  const base = first?.commit.parents.nodes[0]?.oid;
  return { id: String(found.number), pressed, ...stateOf(found, base, main) };
}
