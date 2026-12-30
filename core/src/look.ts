import { type Description, readDocuments } from "./description.ts";
import { personPath, platformPath } from "./files.ts";
import { groupIn, meant } from "./owners.ts";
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

export const silent = (
  adapters: Adapters,
  text: string,
  port: "code" | "sign-in" = "code",
): Obstacle => ({
  title: `${adapters[port].tool} does not answer`,
  text,
  silent: true,
});

export const refused = (obstacle: Obstacle) => ({ outcome: "refused" as const, obstacle });

export const unchanged = "Nothing changed. Try again in a moment.";

const mistake = (path: string, text = "") => ({
  title: `${path} has a mistake`,
  text: "Ask the people who run the platform to correct it in Git.",
  detail: `${path}: ${text}`,
});

const faultIn = ({ faults }: Description, path: string) =>
  faults.find((fault) => fault.path === path);

const noAccess = ({ name }: Who): Obstacle => ({
  title: `${name} has no access yet`,
  text: "Ask the people who run the platform to let you in.",
});

export interface Entered extends Snapshot {
  description: Description;
  groups: readonly string[];
}

export async function enter(
  adapters: Adapters,
  who: Who,
): Promise<Entered | { obstacle: Obstacle }> {
  const [read, known] = await Promise.all([
    answered(adapters.code.read()),
    answered(adapters["sign-in"].groupsOf(who.name)),
  ]);
  if (!known) return { obstacle: silent(adapters, unchanged, "sign-in") };
  const groups = known.value;
  const isName = meant(who.name) === who.name && groupIn(who.name) === undefined;
  if (!groups || !isName) return { obstacle: noAccess(who) };
  if (!read) return { obstacle: silent(adapters, unchanged) };
  const description = readDocuments(read.value.documents);
  const path = personPath(who.name);
  const holder = description.holderFor(who.name);
  if (holder !== who.name) {
    return {
      obstacle: mistake(personPath(holder), `the sign-in writes this name as ${who.name}`),
    };
  }
  const fault = faultIn(description, path);
  return fault ? { obstacle: mistake(path, fault.text) } : { ...read.value, description, groups };
}

export async function look(
  adapters: Adapters,
  { who, now }: Following,
): Promise<{ world: World; revision: string } | { obstacle: Obstacle }> {
  const entered = await enter(adapters, who);
  if ("obstacle" in entered) return entered;
  const { revision, documents, description, groups } = entered;
  const { platform } = description;
  if (!platform) {
    return { obstacle: mistake(platformPath, faultIn(description, platformPath)?.text) };
  }
  const today = now.slice(0, 10);
  return {
    revision,
    world: worldOf({
      who: who.name,
      groups,
      today,
      documents,
      description: { ...description, platform },
    }),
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

const plainVersions = ({ live, previews, older, ...about }: Versions): Versions => ({
  ...about,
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
