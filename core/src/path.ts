import type { Ask } from "./ask.ts";
import type { Document, Json } from "./documents.ts";
import type { Edit, Row, Undo, Way } from "./ports.ts";
import type { Check, World } from "./world.ts";

export interface Obstacle {
  title: string;
  text: string;
  detail?: string;
  way?: Way;
  silent?: true;
}

export interface Plan {
  project: string;
  things: readonly string[];
  summary: string;
  changes: Row[];
  checks: Check[];
  warnings: string[];
  toType?: string;
  obstacle?: Obstacle;
  edit: Edit;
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

export const documentAt = (world: World, path: string) =>
  (world.documents.get(path) ?? {}) as Document;

export const write = (documents: { readonly [path: string]: Json }): Edit => ({
  kind: "write",
  documents,
});
