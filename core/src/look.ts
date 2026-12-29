import { type Description, personPath, platformPath, readDocuments } from "./description.ts";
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

function accessObstacle(description: Description, who: Who): Obstacle | undefined {
  const { platform, people, faults } = description;
  const faultIn = (path: string) => faults.find((fault) => fault.path === path)?.text;
  if (!platform) {
    return {
      title: "The platform cannot be read",
      text: `${platformPath}: ${faultIn(platformPath)}. Correct it in Git first.`,
    };
  }
  if (people.has(who.name)) return undefined;
  const fault = faultIn(personPath(who.name));
  return fault
    ? {
        title: "Your access cannot be read",
        text: `${fault}. Ask the people who run the platform.`,
      }
    : {
        title: `${who.name} has no access yet`,
        text: "Ask the people who run the platform to let you in.",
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
  const { platform } = description;
  const obstacle = accessObstacle(description, who);
  if (obstacle || !platform) return { obstacle: obstacle ?? silent(adapters, unchanged) };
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
