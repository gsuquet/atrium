import type { Ask } from "./ask.ts";
import type { Document, Json } from "./documents.ts";
import type { Edit, Row, Undo, Way } from "./ports.ts";
import type { Check, World } from "./world.ts";

export interface Obstacle {
  title: string;
  text: string;
  way?: Way;
}

export interface Plan {
  project: string;
  summary: string;
  changes: Row[];
  checks: Check[];
  warnings: string[];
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
  onlyAsUndo?: true;
  readsVersions?: true;
  missing(world: World): Obstacle | undefined;
  plan(world: World, ask: Ask): Plan | Obstacle | undefined;
}

export const row = (name: string, value: string): Row => ({ name, value });
export const ok = (text: string): Check => ({ state: "ok", text });

export const isObstacle = (found: Plan | Obstacle): found is Obstacle => "title" in found;

export function rewritten(world: World, path: string, fields: Document): Document {
  const before = world.documents.get(path);
  return { ...(before as Document), ...fields };
}

export const write = (documents: { readonly [path: string]: Json }): Edit => ({
  kind: "write",
  documents,
});

export function costObstacle(check: Check, owner: string, who: string): Obstacle | undefined {
  if (check.state !== "bad") return undefined;
  return {
    title: owner === who ? "This is above your limit" : `This is above the limit of ${owner}`,
    text: `${check.text}. Ask the people who run the platform for a higher limit.`,
  };
}
