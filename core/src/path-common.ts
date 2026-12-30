import type { Ask } from "./ask.ts";
import type { Component, Project } from "./description.ts";
import { describedAt } from "./files.ts";
import { whoOwns } from "./owners.ts";
import { type Obstacle, row } from "./path.ts";
import type { PlaceAnswer, Where } from "./places.ts";
import type { Pressed, Row, Undo, Way } from "./ports.ts";
import type { Type } from "./types.ts";
import { lower, monthly } from "./words.ts";
import type { World } from "./world.ts";

export const way = (text: string, path: string, answers: Way["answers"] = {}): Way => ({
  text,
  path,
  answers,
});

export const askPlatform = "ask the people who run the platform";

export const retireWay = (world: World, project: string, what: string): Undo =>
  world.description.platform.notRetired.includes(project)
    ? { never: `Atrium does not retire anything of ${project}. You can undo it in Git.` }
    : way("Retire it", "retire", { what });

export function mistakeIn({ faults: [fault] }: World): Obstacle | undefined {
  return (
    fault && {
      title: `A file of ${fault.project} has a mistake`,
      text: `Correct it in Git, or ${askPlatform}.`,
      detail: `${fault.path}: ${fault.text}`,
    }
  );
}

export const refusedForMistakes = (world: World, valueFor = (project: string) => project) =>
  [...new Map(world.faults.map((fault) => [fault.project ?? "", fault]))].map(
    ([name, { path, text }]) => ({
      value: valueFor(name),
      text: name,
      why: `${path} has a mistake: ${text}. Correct it in Git first.`,
    }),
  );

export function noProject(world: World): Obstacle | undefined {
  if (world.projects.length > 0) return undefined;
  const mistake = mistakeIn(world);
  if (mistake) return mistake;
  const all = [...world.description.projects.values()];
  const seen = all.filter(({ name, retired }) => !retired && world.mayLook(name));
  if (seen.length > 0) {
    return {
      title: "You can look, not change",
      text: seen
        .map(({ name, owner }) => `Ask ${whoOwns(owner, name)}, to let you change it.`)
        .join(" "),
      way: way("Start a project of your own", "project"),
    };
  }
  const retired = all.find((one) => world.mayRetire(one.name) && canComeBack(world, one));
  if (retired) {
    return {
      title: `Your project ${retired.name} is retired`,
      text: "Bring it back, or start another one.",
      way: way("Bring it back", "bring", { what: projectThing(retired.name) }),
    };
  }
  const unclear = world.uncounted(world.who);
  if (unclear) {
    return {
      title: "A project cannot be read",
      text: `${unclear} If it is yours, ${askPlatform}.`,
    };
  }
  return {
    title: "First, start a project",
    text: "Everything lives in a project. You have none yet.",
    way: way("Start a project", "project"),
  };
}

const typeKinds = { component: "ComponentType", resource: "ResourceType" } as const;

type PartOfProject = keyof typeof typeKinds;

const brokenTypes = ({ description }: World, kind: PartOfProject) =>
  description.faults.flatMap((fault) => {
    const described = describedAt(fault.path);
    return described?.kind === typeKinds[kind] ? [{ ...fault, name: described.name }] : [];
  });

export const typeChoices = (world: World, kind: PartOfProject) => ({
  choices: [...world.description[`${kind}Types`].values()].map(({ id, name, hint }) => ({
    value: id,
    text: name,
    hint,
  })),
  refused: brokenTypes(world, kind).map(({ name, path }) => ({
    value: name,
    text: name,
    why: `${path} has a mistake. Correct it in Git first.`,
  })),
});

export const noType = (kind: PartOfProject) => (world: World) => {
  const none = noProject(world);
  if (none || world.description[`${kind}Types`].size > 0) return none;
  const [broken] = brokenTypes(world, kind);
  return broken
    ? {
        title: `No type of ${kind} can be read`,
        text: `Correct it in Git, or ${askPlatform}.`,
        detail: `${broken.path}: ${broken.text}`,
      }
    : {
        title: `The platform has no type of ${kind} yet`,
        text: `Each one is a file in Git, in types/${kind}s. To have one, ${askPlatform}.`,
      };
};

export function typeNamed<T extends Type>(types: ReadonlyMap<string, T>, id: string): T {
  const found = types.get(id);
  if (!found) throw new Error(`No type is called ${id}`);
  return found;
}

export const canComeBack = (world: World, { retired }: Pick<Project, "retired">) =>
  retired !== undefined && world.today <= retired.until;

export const namesOf = (things: readonly { name: string }[]) =>
  things.map(({ name }) => ({ value: name, text: name }));

export function askProject(world: World, ask: Ask): Project {
  return world.project(
    ask.choice({
      key: "project",
      label: "To which project?",
      choices: namesOf(world.projects),
      refused: refusedForMistakes(world),
    }),
  );
}

export function componentNamed(world: World, name: string): Component {
  const found = world.description.components.get(name);
  if (!found) throw new Error(`No component is called ${name}`);
  return found;
}

export function askPlace(
  { possible, impossible }: Where,
  ask: Ask,
  priceOf: (cost: number) => string = monthly,
): PlaceAnswer | Obstacle {
  const [first] = possible;
  if (!first) {
    const reasons = impossible.map(({ place, why }) => `${place.name}: ${lower(why)}.`);
    return {
      title: "Nothing can run this yet",
      text: [...reasons, `Change an answer, or ${askPlatform}.`].join(" "),
    };
  }
  const chosen = ask.choice({
    key: "place",
    label: "Where it runs",
    choices: possible.map(({ place, why, cost }) => ({
      value: place.id,
      text: place.name,
      why,
      cost: priceOf(cost),
    })),
    refused: impossible.map(({ place, why }) => ({
      value: place.id,
      text: place.name,
      why: `${why}. Choose ${possible.map((one) => one.place.name).join(" or ")}.`,
    })),
  });
  return possible.find(({ place }) => place.id === chosen) ?? first;
}

export const projectThing = (name: string) => `project:${name}`;

const versionMark = "live:";

export const versionOf = (component: string) => versionMark + component;

export const concerns = ({ things }: Pick<Pressed, "things">, name: string) =>
  things.some((thing) =>
    (thing.startsWith(versionMark) ? thing.slice(versionMark.length) : thing)
      .split(">")
      .includes(name),
  );

export const componentsServed = (things: readonly string[]) =>
  things.flatMap((thing) =>
    thing.startsWith(versionMark) ? [thing.slice(versionMark.length)] : [],
  );

export const movesVersion = ({ path }: { path: string }) => path === "live" || path === "back";

export const startsComponents = ({ path, things }: Pick<Pressed, "path" | "things">) =>
  (path === "component" || path === "bring") && componentsServed(things).length > 0;

export const connection = (component: string, resource: string) => `${component}>${resource}`;

export const runsRow = ({ place }: PlaceAnswer): Row =>
  place.home ? row("Runs", place.name) : row("Runs on", place.name);

export const costRow = (cost: number): Row => row("Cost", monthly(cost));

const previewsEnd = "-previews";

export function takenName(world: World, name: string): string | undefined {
  const { components, resources, taken } = world.description;
  const thing = components.get(name) ?? resources.get(name);
  const previewed = name.endsWith(previewsEnd) ? name.slice(0, -previewsEnd.length) : "";
  if (taken.has(previewed) && !resources.has(previewed)) {
    return `${name} is the name of the previews of ${previewed}. Choose another name.`;
  }
  return takenText(name, taken.has(name), thing?.retired && world.mayLook(thing.project));
}

export function takenComponent(world: World, name: string): string | undefined {
  const previews = `${name}${previewsEnd}`;
  return (
    takenName(world, name) ??
    (world.description.taken.has(previews)
      ? `The previews of ${name} need the name ${previews}, which exists already. Choose another name.`
      : undefined)
  );
}

export function takenProject(world: World, name: string): string | undefined {
  const { projects, taken } = world.description;
  const retired = projects.get(name)?.retired && world.mayLook(name);
  return takenText(name, taken.has(`project ${name}`), retired);
}

function takenText(name: string, taken: boolean, retired = false) {
  if (retired) return `${name} is retired, and its name is kept. Choose another name.`;
  return taken ? `${name} exists already. Choose another name.` : undefined;
}
