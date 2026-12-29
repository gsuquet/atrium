import { type Dirent, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { documentsIn } from "@atrium/adapters/github/files";
import type { Documents } from "@atrium/core";

type Entry = Parameters<typeof documentsIn>[0][number];

const described = ["groups", "people", "platform.yaml", "projects"];

function entryAt(folder: string, entry: Dirent): Entry {
  const { name } = entry;
  const path = join(folder, name);
  if (entry.isDirectory()) return { name, object: { entries: entriesIn(path) } };
  const text = entry.isSymbolicLink() ? readlinkSync(path) : readFileSync(path, "utf8");
  return { name, object: { text, isTruncated: false } };
}

const entriesIn = (folder: string): Entry[] =>
  readdirSync(folder, { withFileTypes: true }).map((entry) => entryAt(folder, entry));

export function documentsAt(folder: string): Documents {
  const top = readdirSync(folder, { withFileTypes: true });
  return new Map(
    documentsIn(
      top.filter(({ name }) => described.includes(name)).map((entry) => entryAt(folder, entry)),
    ),
  );
}
