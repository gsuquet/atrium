import { type Question, questionnaire, Unanswered } from "./ask.ts";
import { editOf, isObstacle, type Obstacle, type Path, type Plan } from "./path.ts";
import { component } from "./path-component.ts";
import { endpoint, reach } from "./path-endpoint.ts";
import { project } from "./path-project.ts";
import { resource } from "./path-resource.ts";
import { bring, retire } from "./path-retire.ts";
import { back, live } from "./path-versions.ts";
import type { Answers, Edit, Pressed } from "./ports.ts";
import type { World } from "./world.ts";

export const paths = {
  project,
  component,
  resource,
  endpoint,
  live,
  back,
  reach,
  retire,
  bring,
} satisfies Record<string, Path>;

export type PathId = keyof typeof paths;

export const isPath = (id: string): id is PathId => Object.hasOwn(paths, id);

export type Shown = Pick<
  Plan,
  "project" | "summary" | "changes" | "checks" | "warnings" | "toType" | "undo"
>;

export type Preparation = { path: PathId; name: string; questions: Question[] } & (
  | { state: "asking" }
  | { state: "blocked"; obstacle: Obstacle; shown?: Shown }
  | { state: "ready"; shown: Shown; seen: string }
);

export interface Prepared {
  preparation: Preparation;
  press?: { edit: Edit; pressed: Omit<Pressed, "by" | "at">; toType?: string };
}

export function blocked(
  path: PathId,
  questions: Question[],
  obstacle: Obstacle,
  shown?: Shown,
): Prepared {
  return {
    preparation: {
      path,
      name: paths[path].name,
      questions,
      state: "blocked",
      obstacle,
      ...(shown ? { shown } : {}),
    },
  };
}

function planned(path: Path, ...given: Parameters<Path["plan"]>) {
  try {
    return path.plan(...given);
  } catch (error) {
    if (error instanceof Unanswered) return undefined;
    throw error;
  }
}

function shownOf(plan: Plan): Shown {
  const { project, summary, changes, checks, warnings, toType, undo } = plan;
  return {
    project,
    summary,
    changes,
    checks,
    warnings,
    undo,
    ...(toType === undefined ? {} : { toType }),
  };
}

export function prepareIn(world: World, id: PathId, answers: Answers): Prepared {
  const path: Path = paths[id];
  const missing = path.missing(world);
  if (missing) return blocked(id, [], missing);

  const { ask, questions, unasked } = questionnaire(answers);
  const plan = planned(path, world, ask);
  if (plan && isObstacle(plan)) return blocked(id, questions, plan);
  if (!plan || questions.some(({ fault }) => fault !== undefined)) {
    return { preparation: { path: id, name: path.name, questions, state: "asking" } };
  }
  const extra = unasked();
  if (extra.length > 0) {
    const plural = extra.length > 1;
    return blocked(id, questions, {
      title: `Atrium does not need the answer${plural ? "s" : ""} “${extra.join("”, “")}” here`,
      text: `Leave ${plural ? "them" : "it"} out, or change the answers before ${plural ? "them" : "it"}.`,
    });
  }

  const shown = shownOf(plan);
  if (plan.obstacle) return blocked(id, questions, plan.obstacle, shown);
  const { project: of, things, summary, steps, done, stays, undo, toType } = plan;
  const edit = editOf(world, plan.edit);
  const resolved = Object.fromEntries(questions.map(({ key, value }) => [key, value]));
  return {
    preparation: {
      path: id,
      name: path.name,
      questions,
      state: "ready",
      shown,
      seen: JSON.stringify({ ...plan, edit }),
    },
    press: {
      edit,
      pressed: {
        path: id,
        answers: resolved,
        project: of,
        things,
        summary,
        steps,
        done,
        stays,
        undo,
      },
      ...(toType === undefined ? {} : { toType }),
    },
  };
}
