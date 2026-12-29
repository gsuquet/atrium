import { answered, type Following, look, silent, unchanged, withVersions } from "./look.ts";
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
import { isPath, paths, prepareIn } from "./prepare.ts";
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
  const why = change.because === "stuck" ? "It got stuck in Git" : "Somebody closed it in Git";
  return { ...still, by: "git", why };
}

const finished = 3;

function stepsOf({ steps }: Pressed, at: number, state: "now" | "failed" = "now"): Step[] {
  return ["Saved in Git", ...steps].map((text, index) => {
    if (index === at) return { text, state };
    return { text, state: index < at ? "done" : "next" };
  });
}

const readsVersions = (undo: Undo) =>
  !("never" in undo) && isPath(undo.path) && "readsVersions" in paths[undo.path];

function undoNow(world: World | undefined, undo: Undo): Undo {
  if ("never" in undo || !isPath(undo.path)) return undo;
  if (!world) return { never: "Atrium cannot read the versions now. Look again in a moment." };
  const { preparation } = prepareIn(world, undo.path, undo.answers);
  if (preparation.state === "ready") return undo;
  const why =
    preparation.state === "blocked"
      ? `${preparation.obstacle.title}.`
      : preparation.questions.find(({ fault }) => fault !== undefined)?.fault;
  return { never: `You cannot undo this now. ${why}` };
}

function runOf(
  change: Change,
  progress: Progress | undefined,
  world: World,
  held: World | undefined,
): Run {
  const { id, pressed } = change;
  const { path, answers, project, things, summary, by, at, done, stays } = pressed;
  const run = { id, path, project, things, summary, by, at };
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
        undo: undoNow(readsVersions(pressed.undo) ? held : world, pressed.undo),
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
        undo: undoNow(readsVersions(pressed.undo) ? held : world, pressed.undo),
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

const mayLook = (world: World, change: Change) =>
  change.pressed.by === world.who || (exists(change) && world.mayLook(change.pressed.project));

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
  const held = merged.some(({ pressed }) => readsVersions(pressed.undo))
    ? await withVersions(adapters, world)
    : world;
  return changes.map((change) => runOf(change, progress?.value.get(change.id), world, held));
}

export const latestRuns = (adapters: Adapters, world: World, last: number) =>
  runsIn(
    adapters,
    world,
    adapters.code.changes({
      by: world.who,
      projects: [...world.description.projects.keys()].filter(world.mayLook),
      repositories: repositoriesOf(world),
      last,
    }),
  );

export async function runs(
  adapters: Adapters,
  { last, ...following }: Following & { last: number },
): Promise<Run[] | Obstacle> {
  const looked = await look(adapters, following);
  return "obstacle" in looked ? looked.obstacle : latestRuns(adapters, looked.world, last);
}

export async function follow(
  adapters: Adapters,
  { id, ...following }: Following & { id: string },
): Promise<Run | Obstacle | undefined> {
  const looked = await look(adapters, following);
  if ("obstacle" in looked) return looked.obstacle;
  const change = adapters.code.change(id).then((found) => (found ? [found] : []));
  const found = await runsIn(adapters, looked.world, change);
  return Array.isArray(found) ? found[0] : found;
}
