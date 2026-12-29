import { type Question, questionnaire } from "./ask.ts";
import { isObstacle, type Obstacle, type Path } from "./path.ts";
import { component } from "./path-component.ts";
import { endpoint, reach } from "./path-endpoint.ts";
import { project } from "./path-project.ts";
import { resource } from "./path-resource.ts";
import { bring, retire } from "./path-retire.ts";
import { back, live } from "./path-versions.ts";
import type { Answers, Edit, Pressed, Row, Undo } from "./ports.ts";
import type { Check, World } from "./world.ts";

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

export interface Preparation {
  path: PathId;
  name: string;
  questions: Question[];
  summary?: string;
  changes: Row[];
  checks: Check[];
  warnings: string[];
  obstacle?: Obstacle;
  undo?: Undo;
  ready: boolean;
  seen: string;
}

export interface Prepared {
  preparation: Preparation;
  press?: { edit: Edit; pressed: Omit<Pressed, "by" | "at"> };
}

export const stoppedAt = (path: PathId, questions: Question[], obstacle?: Obstacle): Prepared => ({
  preparation: {
    path,
    name: paths[path].name,
    questions,
    changes: [],
    checks: [],
    warnings: [],
    ...(obstacle ? { obstacle } : {}),
    ready: false,
    seen: "",
  },
});

export function prepareIn(world: World, id: PathId, answers: Answers): Prepared {
  const path: Path = paths[id];
  const missing = path.missing(world);
  if (missing) return stoppedAt(id, [], missing);

  const { ask, questions, unasked } = questionnaire(answers);
  const plan = path.plan(world, ask);
  const extra = unasked();
  if (extra.length > 0) {
    return stoppedAt(id, questions, {
      title: `Nobody asked for ${extra.join(", ")}`,
      text: "Leave it out, or change the answers before it.",
    });
  }
  if (plan && isObstacle(plan)) return stoppedAt(id, questions, plan);
  if (!plan || questions.some(({ fault }) => fault !== undefined)) return stoppedAt(id, questions);

  const { project: of, summary, changes, checks, warnings, obstacle, undo, edit } = plan;
  const { steps, done, stays } = plan;
  const resolved = Object.fromEntries(questions.map(({ key, value }) => [key, value]));
  return {
    preparation: {
      path: id,
      name: path.name,
      questions,
      summary,
      changes,
      checks,
      warnings,
      ...(obstacle ? { obstacle } : {}),
      undo,
      ready: !obstacle && checks.every(({ state }) => state !== "bad"),
      seen: JSON.stringify([summary, changes, checks, warnings, edit]),
    },
    press: {
      edit,
      pressed: { path: id, answers: resolved, project: of, summary, steps, done, stays, undo },
    },
  };
}
