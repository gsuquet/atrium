import { type Documents, wantedOn } from "@atrium/core";
import type { Cloudflare } from "cloudflare";
import { type Act, actOn } from "./act.ts";
import { findIn, foundNothing } from "./found.ts";
import { type Plan, planOf, type Step } from "./plan.ts";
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

const isWaiting = ({ projects }: Plan) => projects.some(({ waits }) => waits.length > 0);

async function changeAll({ projects }: Plan, act: Act, say: Asked["say"]): Promise<boolean> {
  const failed = new Set<string>();
  const take = async (project: string, step: Step) => {
    const words = clean(`${project}: ${wordsFor(step)}`);
    try {
      await act(project, step);
      say(`Done: ${words}`);
      return true;
    } catch (error) {
      say(`Failed: ${words}. ${clean((error as Error).message)}`);
      failed.add(project);
      return false;
    }
  };
  for (const { project, closes } of projects) {
    for (const step of closes) await take(project, step);
  }
  for (const { project, steps } of projects.filter((one) => !failed.has(one.project))) {
    for (const step of steps) if (!(await take(project, step))) break;
  }
  for (const project of failed) say(clean(`The rest of ${project} is not done. Run this again.`));
  return failed.size === 0;
}

export async function run({ documents, today, account, change, say }: Asked): Promise<boolean> {
  const wanted = wantedOn(documents, place, today);
  if (!account) {
    say("What Git asks for. There is no key, so nothing was compared with Cloudflare.");
    const plan = planOf(wanted, foundNothing(wanted));
    linesOfWanted(wanted, plan).forEach(say);
    return !isStopped(plan);
  }

  const { cloudflare, id } = account;
  const found = await findIn(cloudflare, id, wanted);
  const plan = planOf(wanted, found);
  say(
    change ? "What changes on Cloudflare:" : "What would change on Cloudflare. Nothing is changed.",
  );
  linesOfPlan(plan).forEach(say);
  if (!change) return !isStopped(plan);
  const isDone = await changeAll(plan, actOn(cloudflare, id, found), say);
  return isDone && !isStopped(plan) && !isWaiting(plan);
}
