import { apiVersion, type Json, specIn } from "@atrium/core";
import { CORE_SCHEMA, load } from "js-yaml";
import type { Blob } from "./files.ts";

export type Belonging = Partial<Blob>;

export const file = ".github/atrium.yaml";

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

export function belongingIn(found: Belonging | null, address: string): string[] {
  if (!found?.text || found.isTruncated) return [];
  const document = documentIn(found.text);
  const about = (document ?? {}) as Named;
  const [, name = ""] = address.split("/");
  const isRight =
    about.apiVersion === apiVersion &&
    about.kind === "Repository" &&
    String(about.metadata?.name).toLowerCase() === name.toLowerCase();
  const { projects } = specIn(document);
  if (!isRight || !Array.isArray(projects)) return [];
  return projects.filter((project) => typeof project === "string");
}
