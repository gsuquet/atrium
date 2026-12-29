import type { Ask } from "./ask.ts";
import type { Component, Project, ResourceType } from "./description.ts";
import { type Obstacle, row } from "./path.ts";
import { costAt, type PlaceAnswer, type Where } from "./places.ts";
import type { Row, Way } from "./ports.ts";
import { list, onPlace } from "./words.ts";
import type { World } from "./world.ts";

export const way = (text: string, path: string, answers: Way["answers"] = {}): Way => ({
  text,
  path,
  answers,
});

export function noProject(world: World): Obstacle | undefined {
  if (world.projects.length > 0) return undefined;
  const { projects, faults } = world.description;
  const fault = faults.find(({ project }) => project !== undefined && world.mayChange(project));
  if (fault) {
    return {
      title: `${fault.project} cannot be read`,
      text: `${fault.path}: ${fault.text}. Correct it in Git first.`,
    };
  }
  const seen = [...projects.values()].filter(
    ({ name, retired }) => !retired && world.mayLook(name),
  );
  const [first] = seen;
  if (first) {
    return {
      title: `You can look at ${list(seen.map(({ name }) => name))}, not change it`,
      text: `Ask ${first.owner}, who owns ${first.name}.`,
      way: way("Start a project of your own", "project"),
    };
  }
  return {
    title: "First, start a project",
    text: "Everything lives in a project. You have none yet.",
    way: way("Start a project", "project"),
  };
}

export function askProject(world: World, ask: Ask): Project {
  const refused = new Map(
    world.description.faults.flatMap(({ project, path, text }) =>
      project !== undefined && world.mayChange(project)
        ? [[project, `${path} cannot be read: ${text}. Correct it in Git first.`] as const]
        : [],
    ),
  );
  return world.project(
    ask.choice({
      key: "project",
      label: "To which project",
      choices: world.projects.map(({ name }) => ({ value: name, text: name })),
      refused,
    }),
  );
}

export const choicesOf = (things: readonly Component[]) =>
  things.map(({ name }) => ({ value: name, text: name }));

export function componentNamed(world: World, name: string): Component {
  const found = world.description.components.get(name);
  if (!found) throw new Error(`No component is called ${name}`);
  return found;
}

export function askPlace({ possible, impossible }: Where, ask: Ask): PlaceAnswer | Obstacle {
  const [first] = possible;
  if (!first) {
    return {
      title: "No place can run this",
      text: `${impossible.map(({ place, why }) => `${place.name}: ${why}`).join(". ")}.`,
    };
  }
  const chosen = ask.choice({
    key: "place",
    label: "Where it runs",
    choices: possible.map(({ place, why, cost }) => ({
      value: place.id,
      text: place.name,
      hint: `${why}. ${cost > 0 ? `About €${cost} a month` : "€0"}.`,
    })),
    refused: new Map(impossible.map(({ place, why }) => [place.id, `${place.name}: ${why}.`])),
  });
  return possible.find(({ place }) => place.id === chosen) ?? first;
}

export const runsRow = ({ place }: PlaceAnswer): Row =>
  place.home ? row("Runs", place.name) : row("Runs on", place.name);

export const canRunThere = ({ place }: PlaceAnswer) => `It can run ${onPlace(place)}`;

export const costOf = ({ place }: PlaceAnswer, types: Parameters<typeof costAt>[1]) =>
  costAt(place, types);

export const costRow = (cost: number): Row =>
  row("Cost", cost > 0 ? `About €${cost} a month` : "€0");

export const suffixes: Record<ResourceType, string> = {
  database: "db",
  "file-storage": "files",
  queue: "queue",
  cache: "cache",
};
