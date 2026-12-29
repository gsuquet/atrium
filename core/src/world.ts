import type {
  Component,
  Description,
  Endpoint,
  Limits,
  Place,
  Platform,
  Project,
  Resource,
} from "./description.ts";
import type { Documents } from "./documents.ts";
import { costAt } from "./places.ts";
import type { Versions } from "./ports.ts";
import { euros } from "./words.ts";

export interface Check {
  state: "ok" | "warn" | "bad";
  text: string;
}

export interface Facts {
  who: string;
  today: string;
  documents: Documents;
  description: Description & { platform: Platform };
}

export interface World {
  who: string;
  today: string;
  documents: Documents;
  description: Description & { platform: Platform };
  projects: Project[];
  components: Component[];
  resources: Resource[];
  endpoints: Endpoint[];
  mayLook(project: string): boolean;
  mayChange(project: string): boolean;
  mayRetire(project: string): boolean;
  place(id: string): Place;
  project(name: string): Project;
  versions: ReadonlyMap<string, Versions>;
  previewed(component: Component): boolean;
  limitsOf(owner: string): Limits | undefined;
  spent(owner: string): number;
  costCheck(owner: string, added: number): Check;
}

export function worldOf({ who, today, documents, description }: Facts): World {
  const { platform, projects, components, resources, endpoints } = description;

  const right = (name: string) => {
    const project = projects.get(name);
    return project?.owner === who ? "own" : project?.members.get(who);
  };
  const mayChange = (name: string) => right(name) === "own" || right(name) === "change";
  const broken = new Set(description.faults.map(({ project }) => project));
  const active = (name: string) => {
    const project = projects.get(name);
    return project !== undefined && !project.retired;
  };
  const usable = (name: string) => active(name) && mayChange(name) && !broken.has(name);
  const running = <T extends Component | Resource>(all: ReadonlyMap<string, T>) =>
    [...all.values()].filter((thing) => active(thing.project) && !thing.retired);
  const myComponents = running(components).filter(({ project }) => usable(project));

  const place = (id: string) => {
    const found = platform.places.get(id);
    if (!found) throw new Error(`No place is called ${id}`);
    return found;
  };
  const project = (name: string) => {
    const found = projects.get(name);
    if (!found) throw new Error(`No project is called ${name}`);
    return found;
  };
  const limitsOf = (owner: string) => {
    const person = description.people.get(owner);
    return person ? person.limits : platform.limits;
  };
  const spent = (owner: string) =>
    [...running(components), ...running(resources)]
      .filter((thing) => projects.get(thing.project)?.owner === owner)
      .reduce((sum, thing) => sum + costAt(place(thing.runs), [thing.type]), 0);

  return {
    who,
    today,
    documents,
    description,
    projects: [...projects.values()].filter(({ name }) => usable(name)),
    components: myComponents,
    resources: running(resources).filter(({ project }) => usable(project)),
    endpoints: [...endpoints.values()].filter(
      ({ openTo, to }) => openTo !== "nobody" && myComponents.some(({ name }) => name === to),
    ),
    mayLook: (name) => right(name) !== undefined,
    mayChange,
    mayRetire: (name) => right(name) === "own",
    place,
    project,
    versions: new Map(),
    previewed: ({ runs, source }) => place(runs).previews && "repository" in source,
    limitsOf,
    spent,
    costCheck(owner, added) {
      const limits = limitsOf(owner);
      const now = spent(owner);
      const after = now + added;
      if (added === 0) return { state: "ok", text: "It costs nothing more" };
      if (!limits) {
        return { state: "ok", text: `It costs ${euros(after)} a month, was ${euros(now)}` };
      }
      return {
        state: after > limits.cost ? "bad" : "ok",
        text: `${euros(now)} now, ${euros(after)} after. The limit is ${euros(limits.cost)} a month`,
      };
    },
  };
}

export const repositoryOf = ({ source }: Component) =>
  "repository" in source ? source.repository : undefined;

export function versionsOf(world: World, component: Component): Versions {
  return (
    world.versions.get(repositoryOf(component) ?? "") ?? {
      live: undefined,
      previews: [],
      older: [],
    }
  );
}
