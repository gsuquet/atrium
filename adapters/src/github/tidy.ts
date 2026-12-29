import type { Change } from "@atrium/core";
import { type Pull, whyLeft } from "./pulls.ts";

export interface Last {
  change: Change;
  pull: Pull;
  repository?: string;
  takeBack(why: string): Promise<unknown>;
}

export const inParts = <One>(all: readonly One[], size: number): One[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, part) =>
    all.slice(part * size, (part + 1) * size),
  );

export type Settled = (
  ids: readonly string[],
) => Promise<readonly { id: string; isMerged: boolean }[]>;

export async function unsettledIn(
  found: readonly { id: string; state: Pull["state"] }[],
  settled: Settled,
): Promise<string[]> {
  if (found.length === 0) return [];
  const before = await settled(found.map(({ id }) => id));
  const wasMerged = new Map(before.map(({ id, isMerged }) => [id, isMerged]));
  return found.flatMap(({ id, state }) => {
    const isMerged = wasMerged.get(id);
    return isMerged || (isMerged === false && state === "CLOSED") ? [] : [id];
  });
}

const longestSave = 120_000;
const mostTidied = 5;

export async function tidy(all: readonly Last[], now: number): Promise<void> {
  const left = all.flatMap(({ pull, change, takeBack }) => {
    const isLeft = pull.state === "OPEN" && now - Date.parse(change.pressed.at) > longestSave;
    const why = isLeft ? whyLeft(change) : undefined;
    return why ? [() => takeBack(why)] : [];
  });
  for (const close of left.slice(0, mostTidied)) await close().catch(() => undefined);
}
