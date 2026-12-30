import { describedAt, type Json } from "@atrium/core";
import { CORE_SCHEMA, dump, load } from "js-yaml";

export interface Blob {
  text: string | null;
  isTruncated: boolean;
}

export interface Entry {
  name: string;
  object: (Partial<Blob> & { entries?: Entry[] }) | null;
}

const described = /^((platform|projects\/.+)\.yaml|(people|groups|types)\/.+\.ya?ml)$/;

const mayBeInexact = /[\da-f_]{14}|\.(inf|nan)/i;

function isExact(value: Json): boolean {
  if (typeof value === "number") {
    return Number.isInteger(value) ? Number.isSafeInteger(value) : Number.isFinite(value);
  }
  return typeof value !== "object" || value === null || Object.values(value).every(isExact);
}

function documentOf({ text, isTruncated }: Partial<Blob>): Json {
  if (!text || isTruncated) return text ?? "";
  try {
    const document = load(text, { schema: CORE_SCHEMA, maxAliases: 0 }) as Json;
    return mayBeInexact.test(text) && !isExact(document) ? text : document;
  } catch {
    return text;
  }
}

export function* documentsIn(entries: Entry[], folder = ""): Generator<[string, Json]> {
  for (const { name, object } of entries) {
    const path = folder + name;
    if (object?.entries) yield* documentsIn(object.entries, `${path}/`);
    else if (object && described.test(path)) yield [path, documentOf(object)];
  }
}

const byHand: readonly string[] = ["ComponentType", "ResourceType", "Release"];

export function isWritten(path: string): boolean {
  const described = describedAt(path);
  return described !== undefined && !byHand.includes(described.kind) && !path.includes("..");
}

export const fileOf = (document: Json) =>
  new TextEncoder()
    .encode(dump(document, { schema: CORE_SCHEMA, lineWidth: -1, noRefs: true }))
    .toBase64();
