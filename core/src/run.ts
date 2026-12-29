import { type Description, platformPath, readDocuments } from "./description.ts";
import type { Obstacle, Path } from "./path.ts";
import { previewed } from "./path-versions.ts";
import type { Adapters, Answers, Change, Pressed, Progress, Undo, Way } from "./ports.ts";
import {
  isPath,
  type PathId,
  type Preparation,
  type Prepared,
  paths,
  prepareIn,
  stoppedAt,
} from "./prepare.ts";
import { repositoryOf, type World, worldOf } from "./world.ts";

export interface Who {
  name: string;
  agent: boolean;
}

export interface Following {
  who: Who;
  now: string;
}

export interface Asked {
  who: Who;
  path: PathId;
  answers: Answers;
  now: string;
}

export type PressAnswer =
  | { outcome: "saved"; run: string }
  | { outcome: "look-again"; preparation: Preparation }
  | { outcome: "refused"; obstacle: Obstacle };

export interface Step {
  text: string;
  state: "done" | "now" | "next" | "failed";
}

export interface Stopped {
  by: "check" | "git" | "delivery";
  why: string;
  stays: string;
}

export type Run = {
  id: string;
  path: string;
  project: string;
  summary: string;
  by: string;
  at: string;
  steps: Step[];
} & (
  | { state: "saved" }
  | { state: "running"; noReport?: true }
  | { state: "done"; done: Pressed["done"]; undo: Undo }
  | { state: "stopped"; stopped: Stopped; again?: Way }
);

const attempts = 3;

const answered = <T>(asked: Promise<T>): Promise<{ value: T } | undefined> =>
  asked.then(
    (value) => ({ value }),
    () => undefined,
  );

const silent = ({ code }: Adapters, text: string): Obstacle => ({
  title: `${code.tool} does not answer`,
  text,
});

const unchanged = "Nothing changed. Try again in a moment.";

function accessObstacle(description: Description, who: Who): Obstacle | undefined {
  const { platform, people, faults } = description;
  const faultIn = (path: string) => faults.find((fault) => fault.path === path)?.text;
  if (!platform) {
    return {
      title: "The platform cannot be read",
      text: `${platformPath}: ${faultIn(platformPath)}. Correct it in Git first.`,
    };
  }
  if (people.has(who.name)) return undefined;
  const fault = faultIn(`people/${who.name}.yaml`);
  return fault
    ? {
        title: "Your access cannot be read",
        text: `${fault}. Ask the people who run the platform.`,
      }
    : {
        title: `${who.name} has no access yet`,
        text: "Ask the people who run the platform to let you in.",
      };
}

async function look(
  adapters: Adapters,
  who: Who,
  now: string,
): Promise<{ world: World; revision: string } | { obstacle: Obstacle }> {
  const read = await answered(adapters.code.read());
  if (!read) return { obstacle: silent(adapters, unchanged) };
  const { revision, documents } = read.value;
  const description = readDocuments(documents);
  const { platform } = description;
  const obstacle = accessObstacle(description, who);
  if (obstacle || !platform) return { obstacle: obstacle ?? silent(adapters, unchanged) };
  const today = now.slice(0, 10);
  return {
    revision,
    world: worldOf({ who: who.name, today, documents, description: { ...description, platform } }),
  };
}

async function withVersions(adapters: Adapters, world: World): Promise<World | undefined> {
  const repositories = previewed(world).flatMap((component) => repositoryOf(component) ?? []);
  if (repositories.length === 0) return world;
  const versions = await answered(adapters.code.versions([...new Set(repositories)]));
  return versions && { ...world, versions: versions.value };
}

export interface PathAnswer {
  id: PathId;
  name: string;
  gives: string;
  group: Path["group"];
  obstacle?: Obstacle;
}

export async function pathsFor(
  adapters: Adapters,
  { who, now }: Following,
): Promise<PathAnswer[] | Obstacle> {
  const looked = await look(adapters, who, now);
  if ("obstacle" in looked) return looked.obstacle;
  const world = await withVersions(adapters, looked.world);
  return Object.entries<Path>(paths).flatMap(([id, path]) => {
    if (path.onlyAsUndo || !isPath(id)) return [];
    const obstacle =
      world || !path.readsVersions
        ? path.missing(world ?? looked.world)
        : silent(adapters, unchanged);
    const { name, gives, group } = path;
    return [{ id, name, gives, group, ...(obstacle ? { obstacle } : {}) }];
  });
}

async function prepared(
  adapters: Adapters,
  { who, path, answers, now }: Asked,
): Promise<Prepared & { base: string }> {
  const looked = await look(adapters, who, now);
  if ("obstacle" in looked) return { ...stoppedAt(path, [], looked.obstacle), base: "" };
  const { revision: base } = looked;
  const world =
    "readsVersions" in paths[path] ? await withVersions(adapters, looked.world) : looked.world;
  if (!world) return { ...stoppedAt(path, [], silent(adapters, unchanged)), base };
  return { ...prepareIn(world, path, answers), base };
}

export async function prepare(adapters: Adapters, asked: Asked): Promise<Preparation> {
  return (await prepared(adapters, asked)).preparation;
}

export async function press(
  adapters: Adapters,
  asked: Asked & { seen: string },
): Promise<PressAnswer> {
  if (asked.who.agent) {
    return {
      outcome: "refused",
      obstacle: {
        title: "An agent prepares, you press",
        text: "Open what it prepared, and press yourself.",
      },
    };
  }
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const { preparation, press: ready, base } = await prepared(adapters, asked);
    if (!ready || !preparation.ready || preparation.seen !== asked.seen) {
      return { outcome: "look-again", preparation };
    }
    const pressed: Pressed = { ...ready.pressed, by: asked.who.name, at: asked.now };
    const saved = await answered(adapters.code.save({ edit: ready.edit, base, pressed }));
    if (!saved) {
      const text = "It may be saved already. Look in Activity before you try again.";
      return { outcome: "refused", obstacle: silent(adapters, text) };
    }
    if (saved.value !== "moved") return { outcome: "saved", run: saved.value.id };
  }
  return {
    outcome: "refused",
    obstacle: {
      title: "Git is busy",
      text: "Other changes keep coming in. Try again in a moment.",
    },
  };
}

function whyStopped(change: Extract<Change, { state: "stopped" }>): Stopped {
  const { stays } = change.pressed;
  if (change.because === "check") {
    return { by: "check", why: `The check “${change.check}” failed`, stays };
  }
  return {
    by: "git",
    why:
      change.because === "moved"
        ? "Something else changed in Git at the same time"
        : "Somebody closed it in Git",
    stays,
  };
}

function stepsOf({ steps }: Pressed, at: number, state: "now" | "failed"): Step[] {
  return ["Saved in Git", ...steps].map((text, index) => {
    if (index === at) return { text, state };
    return { text, state: index < at ? "done" : "next" };
  });
}

function runOf(change: Change, progress: Progress | undefined): Run {
  const { id, pressed } = change;
  const { path, answers, project, summary, by, at, done, undo, stays } = pressed;
  const run = { id, path, project, summary, by, at };
  const again = isPath(path) ? { again: { text: "Try again", path, answers } } : {};
  if (change.state === "checking")
    return { ...run, state: "saved", steps: stepsOf(pressed, 0, "now") };
  if (change.state === "stopped") {
    const steps = stepsOf(pressed, 0, "failed");
    return { ...run, state: "stopped", steps, stopped: whyStopped(change), ...again };
  }
  switch (progress?.state) {
    case "works":
      return { ...run, state: "done", steps: stepsOf(pressed, 3, "now"), done, undo };
    case "failed": {
      const steps = stepsOf(pressed, progress.while === "building" ? 1 : 2, "failed");
      const stopped = { by: "delivery", why: progress.error, stays } as const;
      return { ...run, state: "stopped", steps, stopped, ...again };
    }
    case "starting":
      return { ...run, state: "running", steps: stepsOf(pressed, 2, "now") };
    case "building":
      return { ...run, state: "running", steps: stepsOf(pressed, 1, "now") };
    case undefined:
      return { ...run, state: "running", steps: stepsOf(pressed, 1, "now"), noReport: true };
  }
}

const mayLook = (world: World, { pressed }: Change) =>
  pressed.by === world.who || world.mayLook(pressed.project);

async function runsFrom(
  adapters: Adapters,
  { who, now }: Following,
  asked: Promise<Change[]>,
): Promise<Run[] | Obstacle> {
  const [looked, found] = await Promise.all([look(adapters, who, now), answered(asked)]);
  if ("obstacle" in looked) return looked.obstacle;
  if (!found) return silent(adapters, unchanged);
  const changes = found.value.filter((change) => mayLook(looked.world, change));
  const merged = changes.filter(({ state }) => state === "merged");
  const progress =
    merged.length > 0 ? await answered(adapters.delivery.progress(merged)) : undefined;
  return changes.map((change) => runOf(change, progress?.value.get(change.id)));
}

export const runs = (adapters: Adapters, following: Following) =>
  runsFrom(adapters, following, adapters.code.changes());

export async function follow(
  adapters: Adapters,
  { id, ...following }: Following & { id: string },
): Promise<Run | Obstacle | undefined> {
  const change = adapters.code.change(id).then((found) => (found ? [found] : []));
  const found = await runsFrom(adapters, following, change);
  return Array.isArray(found) ? found[0] : found;
}
