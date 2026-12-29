import { type Documents, wantedOn } from "@atrium/core";
import type { Cloudflare } from "cloudflare";
import { actOn } from "./act.ts";
import { findIn } from "./found.ts";
import { type Plan, planOf } from "./plan.ts";
import { clean, linesOfPlan, linesOfWanted, wordsFor } from "./words.ts";

const place = "cloudflare";

export interface Asked {
  documents: Documents;
  today: string;
  account?: { id: string; cloudflare: Cloudflare };
  change: boolean;
  say(line: string): void;
}

const isStopped = ({ projects, stops }: Plan) =>
  stops.length > 0 || projects.some((one) => one.stops.length > 0);

export async function run({ documents, today, account, change, say }: Asked): Promise<boolean> {
  const wanted = wantedOn(documents, place, today);
  if (!account) {
    say("What Git asks for. There is no key, so nothing was compared with Cloudflare.");
    linesOfWanted(wanted).forEach(say);
    return wanted.faults.length === 0;
  }

  const { cloudflare, id } = account;
  const found = await findIn(cloudflare, id, wanted);
  const plan = planOf(wanted, found);
  say(
    change ? "What changes on Cloudflare:" : "What would change on Cloudflare. Nothing is changed.",
  );
  linesOfPlan(plan).forEach(say);
  if (!change) return !isStopped(plan);

  const act = actOn(cloudflare, id, new Map(found.workers.map((one) => [one.name, one.id])));
  for (const step of plan.projects.flatMap(({ steps }) => steps)) {
    try {
      await act(step);
    } catch (error) {
      say(`Failed: ${clean(wordsFor(step))}. ${clean((error as Error).message)}`);
      say("Everything before it is done, and nothing after it.");
      return false;
    }
    say(`Done: ${clean(wordsFor(step))}`);
  }
  return !isStopped(plan) && plan.projects.every(({ waits }) => waits.length === 0);
}
