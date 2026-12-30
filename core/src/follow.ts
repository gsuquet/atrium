import { answered, type Following, look, silent, unchanged, withVersions } from "./look.ts";
import { withOvertaken } from "./overtaken.ts";
import type { Obstacle } from "./path.ts";
import type {
  Adapters,
  Change,
  ChangeState,
  MergedChange,
  Pressed,
  Progress,
  Undo,
  Way,
} from "./ports.ts";
import { isPath, type Preparation, paths, prepareIn } from "./prepare.ts";
import type { World } from "./world.ts";

export interface Step {
  text: string;
  state: "done" | "now" | "next" | "failed";
}

export interface Stopped {
  by: "check" | "git" | "delivery";
  why: string;
  stays: string;
  stillRuns: boolean;
}

export type Run = {
  id: string;
  path: string;
  project: string;
  things: readonly string[];
  summary: string;
  by: string;
  at: string;
  steps: Step[];
  moves?: { to: string; from?: string };
  overtaken?: true;
} & (
  | { state: "saved" }
  | { state: "running"; noReport?: true }
  | { state: "done"; finishedAt: string; done: Pressed["done"]; undo: Undo }
  | { state: "stopped"; stopped: Stopped; again?: Way; undo?: Undo }
);

function whyStopped(change: Pressed & Extract<ChangeState, { state: "stopped" }>): Stopped {
  const { stays } = change;
  const still = { stays, stillRuns: true };
  if (change.because === "check") {
    return { ...still, by: "check", why: `The check “${change.check}” failed` };
  }
  if (change.because === "moved") {
    return {
      ...still,
      by: "git",
      why: "Another change came first",
      stays: "Nothing of this change was applied",
    };
  }
  const why = change.because === "stuck" ? "It got stuck in Git" : "It was closed in Git";
  return { ...still, by: "git", why };
}

const finished = 3;

function stepsOf({ steps }: Pressed, at: number, state: "now" | "failed" = "now"): Step[] {
  return ["Saved in Git", ...steps].map((text, index) => {
    if (index === at) return { text, state };
    return { text, state: index < at ? "done" : "next" };
  });
}

export const lastChanges = 100;

export const concerns = ({ things }: Run, name: string) =>
  things.some((thing) =>
    thing
      .replace(/^live:/, "")
      .split(">")
      .includes(name),
  );

const readsVersions = (undo: Undo) =>
  !("never" in undo) && isPath(undo.path) && "readsVersions" in paths[undo.path];

function whyNotReady({ questions }: Preparation): string {
  const wrong = questions.find(({ fault }) => fault !== undefined);
  const isGone = wrong?.choices && !wrong.refused?.some((refused) => refused.value === wrong.value);
  return !wrong?.fault || isGone ? "Something else changed since." : wrong.fault;
}

function undoNow(world: World, held: World | undefined, { project }: Run, undo: Undo): Undo {
  if ("never" in undo || !isPath(undo.path)) return undo;
  if (world.description.projects.has(project) && !world.mayChange(project)) {
    return { never: `Only people who may change ${project} can undo it.` };
  }
  const now = readsVersions(undo) ? held : world;
  if (!now) return { never: "Atrium cannot read the versions now. Look again in a moment." };
  const { preparation } = prepareIn(now, undo.path, undo.answers);
  if (preparation.state === "ready") return undo;
  const why =
    preparation.state === "blocked" ? `${preparation.obstacle.title}.` : whyNotReady(preparation);
  return { never: `You cannot undo this now. ${why}` };
}

function movesOf({ path, answers, undo }: Pressed): Pick<Run, "moves"> {
  if ((path !== "live" && path !== "back") || typeof answers.version !== "string") return {};
  const from = "answers" in undo ? undo.answers.version : undefined;
  return { moves: { to: answers.version, ...(typeof from === "string" ? { from } : {}) } };
}

function runOf(change: Change, progress: Progress | undefined, world: World): Run {
  const { id, pressed } = change;
  const { path, answers, project, things, summary, by, at, done, stays } = pressed;
  const run = { id, path, project, things, summary, by, at, ...movesOf(pressed) };
  if (change.state === "checking") return { ...run, state: "saved", steps: stepsOf(pressed, 0) };
  if (change.state === "stopped") {
    return {
      ...run,
      state: "stopped",
      steps: stepsOf(pressed, 0, "failed"),
      stopped: whyStopped({ ...pressed, ...change }),
      ...(isPath(path) && by === world.who ? { again: { text: "Try again", path, answers } } : {}),
    };
  }
  switch (progress?.state) {
    case "works":
      return {
        ...run,
        state: "done",
        finishedAt: progress.at,
        steps: stepsOf(pressed, finished),
        done,
        undo: pressed.undo,
      };
    case "failed":
      return {
        ...run,
        state: "stopped",
        steps: stepsOf(pressed, progress.while === "building" ? 1 : 2, "failed"),
        stopped: {
          by: "delivery",
          why: progress.error,
          stillRuns: progress.stillRuns,
          stays: progress.stillRuns
            ? `It is saved in Git, but it did not happen. ${stays}`
            : "It is saved in Git, but it is not finished. Look at what runs now",
        },
        undo: pressed.undo,
      };
    case "starting":
      return { ...run, state: "running", steps: stepsOf(pressed, 2) };
    case "building":
      return { ...run, state: "running", steps: stepsOf(pressed, 1) };
    case undefined:
      return { ...run, state: "running", steps: stepsOf(pressed, 1), noReport: true };
  }
}

const isMerged = (change: Change): change is MergedChange => change.state === "merged";

const exists = (change: Change) => change.pressed.path !== "project" || isMerged(change);

function isOfOlder(world: World, { pressed }: Change): boolean {
  const started = world.description.projects.get(pressed.project)?.started;
  return started !== undefined && pressed.at < started;
}

function mayLook(world: World, change: Change): boolean {
  const { by, project } = change.pressed;
  if (!exists(change)) return by === world.who;
  return !isOfOlder(world, change) && (by === world.who || world.mayLook(project));
}

const repositoriesOf = (world: World) => [
  ...new Set(
    world.description.claims
      .filter(({ project }) => world.mayLook(project) || !world.description.projects.has(project))
      .map(({ repository }) => repository),
  ),
];

async function runsIn(
  adapters: Adapters,
  world: World,
  asked: Promise<Change[]>,
): Promise<Run[] | Obstacle> {
  const found = await answered(asked);
  if (!found) return silent(adapters, unchanged);
  const changes = found.value.filter((change) => mayLook(world, change));
  const merged = changes.filter(isMerged);
  const progress =
    merged.length > 0 ? await answered(adapters.delivery.progress(merged)) : undefined;
  return changes.map((change) => runOf(change, progress?.value.get(change.id), world));
}

const undoOf = (run: Run) => ("undo" in run ? run.undo : undefined);

async function withUndoNow(adapters: Adapters, world: World, runs: readonly Run[]): Promise<Run[]> {
  const isAsked = runs.map(undoOf).some((undo) => undo && readsVersions(undo));
  const held = isAsked ? await withVersions(adapters, world) : world;
  return runs.map((run) => {
    const undo = undoOf(run);
    return undo ? { ...run, undo: undoNow(world, held, run, undo) } : run;
  });
}

export async function latestRuns(adapters: Adapters, world: World, last: number) {
  const found = await runsIn(
    adapters,
    world,
    adapters.code.changes({
      by: world.who,
      projects: [...world.description.projects.keys()].filter(world.mayLook),
      repositories: repositoriesOf(world),
      last,
    }),
  );
  return Array.isArray(found) ? withOvertaken(found) : found;
}

export async function runs(
  adapters: Adapters,
  { last, ...following }: Following & { last: number },
): Promise<Run[] | Obstacle> {
  const looked = await look(adapters, following);
  if ("obstacle" in looked) return looked.obstacle;
  const found = await latestRuns(adapters, looked.world, last);
  return Array.isArray(found) ? withUndoNow(adapters, looked.world, found) : found;
}

export async function follow(
  adapters: Adapters,
  { id, ...following }: Following & { id: string },
): Promise<Run | Obstacle | undefined> {
  const looked = await look(adapters, following);
  if ("obstacle" in looked) return looked.obstacle;
  const change = adapters.code.change(id).then((found) => (found ? [found] : []));
  const found = await runsIn(adapters, looked.world, change);
  return Array.isArray(found) ? (await withUndoNow(adapters, looked.world, found))[0] : found;
}
