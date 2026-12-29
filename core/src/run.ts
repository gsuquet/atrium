import { lastChanges, latestRuns } from "./follow.ts";
import {
  answered,
  type Following,
  look,
  silent,
  unchanged,
  type Who,
  withVersions,
} from "./look.ts";
import { isObstacle, type Obstacle, type Path } from "./path.ts";
import type { Adapters, Answers, Pressed } from "./ports.ts";
import {
  blocked,
  isPath,
  type PathId,
  type Preparation,
  type Prepared,
  paths,
  prepareIn,
} from "./prepare.ts";

export interface Asked {
  who: Who;
  path: PathId;
  answers: Answers;
  now: string;
}

export type PressAnswer =
  | { outcome: "saved"; run: string }
  | { outcome: "look-again"; preparation: Preparation }
  | { outcome: "refused" | "unsure"; obstacle: Obstacle };

const attempts = 3;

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
  const looked = await look(adapters, { who, now });
  if ("obstacle" in looked) return looked.obstacle;
  const [versioned, runs] = await Promise.all([
    withVersions(adapters, looked.world),
    latestRuns(adapters, looked.world, lastChanges),
  ]);
  const world = {
    ...(versioned ?? looked.world),
    runs: isObstacle(runs) ? [] : runs,
  };
  return Object.entries<Path>(paths).flatMap(([id, path]) => {
    if (!isPath(id)) return [];
    const isUnread = (path.readsVersions && !versioned) || (path.readsRuns && isObstacle(runs));
    const obstacle = isUnread ? silent(adapters, unchanged) : path.missing(world);
    if (obstacle && path.listedWhenPossible) return [];
    const { name, gives, group } = path;
    return [{ id, name, gives, group, ...(obstacle ? { obstacle } : {}) }];
  });
}

async function prepared(
  adapters: Adapters,
  { who, path, answers, now }: Asked,
): Promise<Prepared & { base: string }> {
  const looked = await look(adapters, { who, now });
  if ("obstacle" in looked) return { ...blocked(path, [], looked.obstacle), base: "" };
  const { revision: base } = looked;
  const { readsVersions, readsRuns }: Path = paths[path];
  if (!readsVersions && !readsRuns) {
    return { ...prepareIn(looked.world, path, answers), base };
  }
  const world = readsVersions ? await withVersions(adapters, looked.world) : looked.world;
  const runs = world ? await latestRuns(adapters, world, lastChanges) : silent(adapters, unchanged);
  if (!world || isObstacle(runs)) {
    return { ...blocked(path, [], isObstacle(runs) ? runs : silent(adapters, unchanged)), base };
  }
  return { ...prepareIn({ ...world, runs }, path, answers), base };
}

export async function prepare(adapters: Adapters, asked: Asked): Promise<Preparation> {
  return (await prepared(adapters, asked)).preparation;
}

export async function press(
  adapters: Adapters,
  asked: Asked & { seen: string; typed?: string },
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
    if (preparation.state === "blocked" && preparation.obstacle.silent) {
      return { outcome: "refused", obstacle: preparation.obstacle };
    }
    if (!ready || preparation.state !== "ready" || preparation.seen !== asked.seen) {
      return { outcome: "look-again", preparation };
    }
    if (
      ready.toType !== undefined &&
      (typeof asked.typed !== "string" || asked.typed.trim() !== ready.toType)
    ) {
      return {
        outcome: "refused",
        obstacle: {
          title: "Type the name first",
          text: `Write ${ready.toType} to say that you are sure.`,
        },
      };
    }
    const pressed: Pressed = { ...ready.pressed, by: asked.who.name, at: asked.now };
    const saved = await answered(adapters.code.save({ edit: ready.edit, base, pressed }));
    if (!saved) {
      const text = "It may be saved already. Look in Activity before you try again.";
      return { outcome: "unsure", obstacle: silent(adapters, text) };
    }
    if (saved.value === "refused") {
      return {
        outcome: "refused",
        obstacle: {
          title: "Git does not let you do this",
          text: "Nothing changed. Ask the people who run the platform for the right to do it.",
        },
      };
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
