import type { Change } from "@atrium/core";
import { type Pull, whyLeft } from "./pulls.ts";

export interface Last {
  change: Change;
  pull: Pull;
  takeBack(why: string): Promise<unknown>;
}

const longestSave = 120_000;
const mostTidied = 10;

export async function tidy(all: readonly Last[], now: number): Promise<void> {
  const left = all.flatMap(({ pull, change, takeBack }) => {
    const isLeft = pull.state === "OPEN" && now - Date.parse(change.pressed.at) > longestSave;
    const why = isLeft ? whyLeft(change) : undefined;
    return why ? [() => takeBack(why)] : [];
  });
  for (const close of left.slice(0, mostTidied)) await close().catch(() => undefined);
}
