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
  id: string;
  name: string;
  note: string;
}

export interface Preview extends Version {
  address?: string;
  works?: boolean;
  checks: "passed" | "running" | "failed";
  fits: boolean;
  asksMore?: boolean;
}

export interface Held {
  live?: Version;
  previews: Preview[];
  older: Version[];
}

export interface Versions extends Held {
  belongsTo: { projects: readonly string[]; file: string };
  isUnguarded?: boolean;
  isUnread?: boolean;
}

export type Edit =
  | { kind: "write"; documents: { readonly [path: string]: Json } }
  | { kind: "live"; repository: string; version: string; live?: string }
  | { kind: "back"; repository: string; version: string; live: string };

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
  things: readonly string[];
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
  | { state: "merged"; at: string; revision: string; repository?: string }
  | { state: "stopped"; because: "check"; check: string }
  | { state: "stopped"; because: "moved" | "closed" | "stuck" };

export type Change = { id: string; pressed: Pressed } & ChangeState;

export type MergedChange = Extract<Change, { state: "merged" }>;

export type Saved = { id: string } | "moved" | "refused";

export interface Listed {
  by: string;
  projects: readonly string[];
  repositories: readonly string[];
  last: number;
}

export interface Code extends Adapter {
  read(): Promise<Snapshot>;
  versions(repositories: readonly string[]): Promise<ReadonlyMap<string, Versions>>;
  save(proposal: Proposal): Promise<Saved>;
  change(id: string): Promise<Change | undefined>;
  changes(asked: Listed): Promise<Change[]>;
  toPress?(person: string): Promise<Code | "too-many">;
}

export type Progress =
  | { state: "building" }
  | { state: "starting" }
  | { state: "works"; at: string }
  | { state: "failed"; while: "building" | "starting"; error: string; stillRuns: boolean };

export interface Delivery extends Adapter {
  progress(changes: readonly MergedChange[]): Promise<ReadonlyMap<string, Progress>>;
}

export interface Confirming {
  person: string;
  what: string;
  now: string;
  proof?: string;
}

export interface PasskeyAsk {
  challenge: string;
  passkeys: readonly string[];
}

export type Confirmed = "yes" | "no" | "no-passkey" | { ask: PasskeyAsk };

export interface NewPasskeyAsk extends PasskeyAsk {
  person: string;
}

export interface NewPasskey {
  person: string;
  now: string;
  made: string;
  proof?: string;
}

export type AddedPasskey = "added" | "no" | "too-many" | { ask: PasskeyAsk };

export interface Passkeys {
  of(person: string): Promise<readonly { addedAt: string }[]>;
  askForNew(person: string, now: string): Promise<NewPasskeyAsk>;
  add(asked: NewPasskey): Promise<AddedPasskey>;
}

export interface SignIn extends Adapter {
  groupsOf(person: string): Promise<readonly string[] | undefined>;
  confirms(asked: Confirming): Promise<Confirmed>;
  passkeys?: Passkeys;
}

export type Adapters = Record<Exclude<Port, "code" | "delivery" | "sign-in">, Adapter> & {
  "sign-in": SignIn;
  code: Code;
  delivery: Delivery;
};
