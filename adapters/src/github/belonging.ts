import { type Json, specIn } from "@atrium/core";
import { CORE_SCHEMA, load } from "js-yaml";
import type { Blob } from "./files.ts";

export type Belonging = Partial<Blob>;

export const file = ".github/atrium.yaml";
const apiVersion = "atrium.gsuquet.com/v1alpha1";

interface Named {
  apiVersion?: unknown;
  kind?: unknown;
  metadata?: { name?: unknown } | null;
}

function documentIn(text: string): Json {
  try {
    return load(text, { schema: CORE_SCHEMA, maxAliases: 0 }) as Json;
  } catch {
    return null;
  }
}

const longest = 10_000;

export function belongingIn(found: Belonging | null, address: string): string[] {
  if (!found?.text || found.isTruncated || found.text.length > longest) return [];
  const document = documentIn(found.text);
  const about = (document ?? {}) as Named;
  const [, name = ""] = address.split("/");
  const written = about.metadata?.name;
  const isRight =
    typeof written === "string" &&
    written.toLowerCase() === name.toLowerCase() &&
    about.apiVersion === apiVersion &&
    about.kind === "Repository";
  const { projects } = specIn(document);
  if (!isRight || !Array.isArray(projects)) return [];
  return projects.filter((one) => typeof one === "string" && one.length <= 100).slice(0, 100);
}
