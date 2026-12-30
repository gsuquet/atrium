import type { Run } from "./follow.ts";
import { componentsServed, projectThing, startsComponents } from "./path-common.ts";

const reachedGit = (run: Run) => run.state !== "stopped" || run.stopped.by === "delivery";

const endsWhatStarts = (later: Run, run: Run) =>
  startsComponents(run) &&
  componentsServed(run.things).every((name) => componentsServed(later.things).includes(name));

const isAbout = (later: Run, run: Run) =>
  run.things.every((thing) => later.things.includes(thing)) ||
  (later.path === "retire" &&
    later.state === "done" &&
    (later.things.includes(projectThing(run.project)) || endsWhatStarts(later, run)));

function overtakes(later: Run, run: Run): boolean {
  if (!isAbout(later, run) || (reachedGit(run) && !reachedGit(later))) return false;
  if (later.state === "saved" && reachedGit(run)) return false;
  if (later.by === run.by) return true;
  const solves = reachedGit(run) || later.summary === run.summary;
  return solves && run.state === "stopped" && later.state === "done";
}

function repeats(run: Run, before: readonly Run[]): boolean {
  const last = before.find((one) => reachedGit(one) && isAbout(one, run));
  return !reachedGit(run) && last?.by === run.by && last.summary === run.summary;
}

export const withOvertaken = (runs: readonly Run[]): Run[] =>
  runs.map((run, index) =>
    runs.slice(0, index).some((later) => overtakes(later, run)) ||
    repeats(run, runs.slice(index + 1))
      ? { ...run, overtaken: true }
      : run,
  );
