import { type Description, readDocuments } from "./description.ts";
import { personPath, platformPath } from "./files.ts";
import { groupIn, meant } from "./owners.ts";
import type { Obstacle } from "./path.ts";
import { previewed } from "./path-versions.ts";
import type { Adapters, Snapshot } from "./ports.ts";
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

export async function withVersions(adapters: Adapters, world: World): Promise<World | undefined> {
  const repositories = previewed(world).flatMap((component) => repositoryOf(component) ?? []);
  if (repositories.length === 0) return world;
  const versions = await answered(adapters.code.versions([...new Set(repositories)]));
  return versions && { ...world, versions: versions.value };
}
