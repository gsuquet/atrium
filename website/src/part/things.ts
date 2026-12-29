import type { ProjectSeen, Run } from "@atrium/core";
import { hrefs } from "../router.ts";
import { currentOf } from "../states.ts";
import { isComponent, isKept, isThere, mayAdd, type Part, partsOf } from "../things.ts";

export interface Placed<T> {
  project: ProjectSeen;
  thing: T;
}

export function placedPart(project: ProjectSeen, name: string) {
  const thing = partsOf(project).find((part) => part.name === name);
  return thing && { project, thing };
}

export const hrefOfPart = ({ project, thing }: Placed<Part>) =>
  isComponent(thing)
    ? hrefs.component(project.name, thing.name)
    : hrefs.resource(project.name, thing.name);

export const usersOf = (project: ProjectSeen, name: string): Placed<Part>[] =>
  isThere(project)
    ? project.components
        .filter((component) => isThere(component) && component.uses.includes(name))
        .map((thing) => ({ project, thing }))
    : [];

export const mayChange = ({ project, thing }: Placed<Part>) => mayAdd(project) && isKept(thing);

export const otherThanCurrent = (changes: readonly Run[]) =>
  changes.filter(({ id }) => id !== currentOf(changes)?.id);
