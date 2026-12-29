import { type Description, type Platform, readDocuments } from "./description.ts";
import { personPath, platformPath } from "./files.ts";
import type { Obstacle } from "./path.ts";
import { previewed } from "./path-versions.ts";
import type { Adapters } from "./ports.ts";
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
});

export const unchanged = "Nothing changed. Try again in a moment.";

const mistake = (path: string, text = "") => ({
  title: `${path} has a mistake`,
  text: "Ask the people who run the platform to correct it in Git.",
  detail: `${path}: ${text}`,
});

function access(
  { platform, people, faults }: Description,
  { name }: Who,
): { platform: Platform } | { obstacle: Obstacle } {
  const faultIn = (path: string) => faults.find((fault) => fault.path === path);
  if (!platform) return { obstacle: mistake(platformPath, faultIn(platformPath)?.text) };
  if (people.has(name)) return { platform };
  const path = personPath(name);
  const fault = faultIn(path);
  return {
    obstacle: fault
      ? mistake(path, fault.text)
      : {
          title: `${name} has no access yet`,
          text: "Ask the people who run the platform to let you in.",
        },
  };
}

export async function look(
  adapters: Adapters,
  { who, now }: Following,
): Promise<{ world: World; revision: string } | { obstacle: Obstacle }> {
  const read = await answered(adapters.code.read());
  if (!read) return { obstacle: silent(adapters, unchanged) };
  const { revision, documents } = read.value;
  const description = readDocuments(documents);
  const found = access(description, who);
  if ("obstacle" in found) return found;
  const { platform } = found;
  const today = now.slice(0, 10);
  return {
    revision,
    world: worldOf({ who: who.name, today, documents, description: { ...description, platform } }),
  };
}

export async function withVersions(adapters: Adapters, world: World): Promise<World | undefined> {
  const repositories = previewed(world).flatMap((component) => repositoryOf(component) ?? []);
  if (repositories.length === 0) return world;
  const versions = await answered(adapters.code.versions([...new Set(repositories)]));
  return versions && { ...world, versions: versions.value };
}
