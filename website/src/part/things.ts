import type { ComponentSeen, ProjectSeen, ResourceSeen, Run } from "@atrium/core";
import { isAbout } from "../atrium.ts";
import type { Status } from "../components/StatusMark.tsx";
import { hrefs } from "../router.ts";
import { isMoving, retired } from "../states.ts";

export type Part = ComponentSeen | ResourceSeen;

export interface Placed<T> {
  project: ProjectSeen;
  thing: T;
}

export const isComponent = (part: Part): part is ComponentSeen => "uses" in part;

export const partsOf = ({ components, resources }: ProjectSeen): Part[] => [
  ...components,
  ...resources,
];

export function placedPart(projects: readonly ProjectSeen[], name: string) {
  for (const project of projects) {
    const thing = partsOf(project).find((part) => part.name === name);
    if (thing) return { project, thing };
  }
  return undefined;
}

export const hrefOfPart = ({ project, thing }: Placed<Part>) =>
  isComponent(thing)
    ? hrefs.component(project.name, thing.name)
    : hrefs.resource(project.name, thing.name);

export const usersOf = (projects: readonly ProjectSeen[], name: string): Placed<Part>[] =>
  projects
    .filter((project) => !project.retired)
    .flatMap((project) =>
      project.components
        .filter((component) => !component.retired && component.uses.includes(name))
        .map((thing) => ({ project, thing })),
    );

export const mayChange = ({ project, thing }: Placed<Part>) =>
  project.may !== "look" && !project.retired && !thing.retired;

const concerns = (named: string, name: string) =>
  named
    .replace(/^live:/, "")
    .split(">")
    .includes(name);

export const changesOf = (runs: readonly Run[], project: string, name: string) =>
  runs.filter((run) => isAbout(run, project) && run.things.some((thing) => concerns(thing, name)));

export function currentOf(changes: readonly Run[]): Run | undefined {
  const [last] = changes;
  return changes.find(isMoving) ?? (last?.state === "stopped" ? last : undefined);
}

export const otherThanCurrent = (changes: readonly Run[]) =>
  changes.filter(({ id }) => id !== currentOf(changes)?.id);

export function statusOf(changes: readonly Run[], gone: boolean): Status | undefined {
  const change = currentOf(changes);
  if (change && isMoving(change)) return { state: "running", word: "Changing" };
  if (gone) return retired;
  return change && { state: "failed", word: "A change stopped" };
}

export function liveStatus(changes: readonly Run[], name: string): Status {
  const change = currentOf(changes.filter(({ things }) => things.includes(`live:${name}`)));
  if (change?.state === "running") return { state: "running", word: "Going live" };
  return change?.state === "stopped" && change.stopped.by === "delivery"
    ? { state: "failed", word: "Did not go live" }
    : { state: "works", word: "Live" };
}

export const sentence = (text: string) => `${text.replace(/\.+$/, "")}.`;

export const onPlace = ({ home, name }: Part["runs"]) =>
  home ? name.charAt(0).toLowerCase() + name.slice(1) : `on ${name}`;

export const monthly = (cost: string, amount: number) =>
  `${amount > 0 ? "About " : ""}${cost} a month`;
