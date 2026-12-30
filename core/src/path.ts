import type { Ask } from "./ask.ts";
import { filesOf, type Specs, specIn } from "./files.ts";
import type { Edit, Row, Undo, Way } from "./ports.ts";
import type { Check, World } from "./world.ts";

export interface Obstacle {
  title: string;
  text: string;
  detail?: string;
  way?: Way;
  silent?: true;
}

export type Draft = Exclude<Edit, { kind: "write" }> | { kind: "write"; specs: Specs };

export interface Plan {
  project: string;
  things: readonly string[];
  summary: string;
  changes: Row[];
  checks: Check[];
  warnings: string[];
  toType?: string;
  obstacle?: Obstacle;
  edit: Draft;
  steps: [string, string];
  done: { title: string; rows: Row[] };
  stays: string;
  undo: Undo;
}

export interface Path {
  name: string;
  gives: string;
  group: "Create" | "Change" | "End";
  listedWhenPossible?: true;
  readsRuns?: true;
  readsVersions?: true;
  missing(world: World): Obstacle | undefined;
  plan(world: World, ask: Ask): Plan | Obstacle;
}

export const row = (name: string, value: string): Row => ({ name, value });
export const ok = (text: string): Check => ({ state: "ok", text });

export const isObstacle = (found: object): found is Obstacle => "title" in found;

export const specAt = (world: World, path: string) => specIn(world.documents.get(path));

export const write = (specs: Specs): Draft => ({ kind: "write", specs });

export const editOf = (world: World, draft: Draft): Edit =>
  draft.kind === "write"
    ? { kind: "write", documents: filesOf(draft.specs, world.documents) }
    : draft;
