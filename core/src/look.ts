import { type Description, readDocuments } from "./description.ts";
import { personPath, platformPath } from "./files.ts";
import type { Obstacle } from "./path.ts";
import { previewed } from "./path-versions.ts";
import type { Adapters, Snapshot, Version, Versions } from "./ports.ts";
import { repositoryOf, type World, worldOf } from "./world.ts";

export interface Who {
  name: string;
  agent: boolean;
}

export interface Following {
  who: Who;
  now: string;
}

export const answered = <T>(asked: Promise<T>): Promise<{ value: T } | undefined> =>
  asked.then(
    (value) => ({ value }),
    () => undefined,
  );

export const silent = ({ code }: Adapters, text: string): Obstacle => ({
  title: `${code.tool} does not answer`,
  text,
  silent: true,
});

export const unchanged = "Nothing changed. Try again in a moment.";

const mistake = (path: string, text = "") => ({
  title: `${path} has a mistake`,
  text: "Ask the people who run the platform to correct it in Git.",
  detail: `${path}: ${text}`,
});

const faultIn = ({ faults }: Description, path: string) =>
  faults.find((fault) => fault.path === path);

function whyNoAccess(description: Description, { name }: Who): Obstacle | undefined {
  if (description.people.has(name)) return undefined;
  const path = personPath(name);
  const fault = faultIn(description, path);
  return fault
    ? mistake(path, fault.text)
    : {
        title: `${name} has no access yet`,
        text: "Ask the people who run the platform to let you in.",
      };
}

export async function enter(
  adapters: Adapters,
  who: Who,
): Promise<(Snapshot & { description: Description }) | { obstacle: Obstacle }> {
  const read = await answered(adapters.code.read());
  if (!read) return { obstacle: silent(adapters, unchanged) };
  const description = readDocuments(read.value.documents);
  const obstacle = whyNoAccess(description, who);
  return obstacle ? { obstacle } : { ...read.value, description };
}

export async function look(
  adapters: Adapters,
  { who, now }: Following,
): Promise<{ world: World; revision: string } | { obstacle: Obstacle }> {
  const entered = await enter(adapters, who);
  if ("obstacle" in entered) return entered;
  const { revision, documents, description } = entered;
  const { platform } = description;
  if (!platform) {
    return { obstacle: mistake(platformPath, faultIn(description, platformPath)?.text) };
  }
  const today = now.slice(0, 10);
  return {
    revision,
    world: worldOf({ who: who.name, today, documents, description: { ...description, platform } }),
  };
}

const hidden = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

const plain = (text: string) =>
  text
    .replace(/[\t\n\r]+/g, " ")
    .replace(
      hidden,
      (sign) => `[U+${sign.codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0")}]`,
    );

const plainVersion = <T extends Version>(version: T): T => ({
  ...version,
  name: plain(version.name),
  note: plain(version.note),
});

const plainVersions = ({ live, previews, older }: Versions): Versions => ({
  ...(live ? { live: plainVersion(live) } : {}),
  previews: previews.map(plainVersion),
  older: older.map(plainVersion),
});

export async function readVersions({ code }: Adapters, repositories: readonly string[]) {
  const found = await answered(code.versions([...new Set(repositories)]));
  return (
    found && new Map([...found.value].map(([name, versions]) => [name, plainVersions(versions)]))
  );
}

export async function withVersions(adapters: Adapters, world: World): Promise<World | undefined> {
  const repositories = previewed(world).flatMap((component) => repositoryOf(component) ?? []);
  if (repositories.length === 0) return world;
  const versions = await readVersions(adapters, repositories);
  return versions && { ...world, versions };
}
