import type { Json } from "@atrium/core";
import { CORE_SCHEMA, dump, load } from "js-yaml";

export interface Blob {
  text: string | null;
  isTruncated: boolean;
}

export interface Entry {
  path: string;
  object: (Partial<Blob> & { entries?: Entry[] }) | null;
}

const described = /^(platform|people\/.+|projects\/.+)\.yaml$/;

function documentOf({ text, isTruncated }: Partial<Blob>): Json {
  if (!text || isTruncated) return text ?? "";
  try {
    return load(text, { schema: CORE_SCHEMA, maxAliases: 0 }) as Json;
  } catch {
    return text;
  }
}

export function* documentsIn(entries: Entry[]): Generator<[string, Json]> {
  for (const { path, object } of entries) {
    if (object?.entries) yield* documentsIn(object.entries);
    else if (object && described.test(path)) yield [path, documentOf(object)];
  }
}

export const fileOf = (document: Json) =>
  new TextEncoder()
    .encode(dump(document, { schema: CORE_SCHEMA, lineWidth: -1, noRefs: true }))
    .toBase64();
