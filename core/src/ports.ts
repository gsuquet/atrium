import type { Documents, Json } from "./documents.ts";

export const ports = [
  "code",
  "runtime",
  "delivery",
  "sign-in",
  "secrets",
  "signals",
  "cost",
] as const;

export type Port = (typeof ports)[number];

export interface Adapter {
  tool: string;
  works(): Promise<boolean>;
}

export interface Snapshot {
  revision: string;
  documents: Documents;
}

export interface Version {
  name: string;
  note: string;
  revision: string;
}

export interface Preview extends Version {
  works: boolean;
  checks: "passed" | "running" | "failed";
  fits: boolean;
}

export interface Versions {
  live?: Version;
  previews: Preview[];
  older: Version[];
}

export type Edit =
  | { kind: "write"; documents: { readonly [path: string]: Json } }
  | { kind: "live"; repository: string; preview: string; revision: string; live?: string }
  | { kind: "back"; repository: string; revision: string; live: string };

export type Answers = { readonly [question: string]: string | readonly string[] };

export interface Way {
  text: string;
  path: string;
  answers: Answers;
}

export type Undo = Way | { never: string };

export interface Row {
  name: string;
  value: string;
}

export interface Pressed {
  path: string;
  answers: Answers;
  by: string;
  at: string;
  project: string;
  summary: string;
  steps: readonly [string, string];
  done: { title: string; rows: Row[] };
  stays: string;
  undo: Undo;
}

export interface Proposal {
  edit: Edit;
  base: string;
  pressed: Pressed;
}

export type ChangeState =
  | { state: "checking" }
  | { state: "merged" }
  | { state: "stopped"; because: "check"; check: string }
  | { state: "stopped"; because: "moved" | "closed" };

export type Change = { id: string; pressed: Pressed } & ChangeState;

export type Saved = { id: string } | "moved";

export interface Code extends Adapter {
  read(): Promise<Snapshot>;
  versions(repositories: readonly string[]): Promise<ReadonlyMap<string, Versions>>;
  save(proposal: Proposal): Promise<Saved>;
  change(id: string): Promise<Change | undefined>;
  changes(): Promise<Change[]>;
}

export type Progress =
  | { state: "building" }
  | { state: "starting" }
  | { state: "works" }
  | { state: "failed"; while: "building" | "starting"; error: string };

export interface Delivery extends Adapter {
  progress(changes: readonly Change[]): Promise<ReadonlyMap<string, Progress>>;
}

export type Adapters = Record<Exclude<Port, "code" | "delivery">, Adapter> & {
  code: Code;
  delivery: Delivery;
};
