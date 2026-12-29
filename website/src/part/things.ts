import type { ProjectSeen, Run } from "@atrium/core";
import { hrefs } from "../router.ts";
import { currentOf } from "../states.ts";
import { isComponent, isKept, isThere, mayAdd, type Part, partsOf } from "../things.ts";

export interface Placed<T> {
  project: ProjectSeen;
  thing: T;
}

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
    .filter(isThere)
    .flatMap((project) =>
      project.components
        .filter((component) => isThere(component) && component.uses.includes(name))
        .map((thing) => ({ project, thing })),
    );

export const mayChange = ({ project, thing }: Placed<Part>) => mayAdd(project) && isKept(thing);

export const otherThanCurrent = (changes: readonly Run[]) =>
  changes.filter(({ id }) => id !== currentOf(changes)?.id);
