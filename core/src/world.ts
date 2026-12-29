import {
  type Claim,
  type Component,
  type Description,
  type Endpoint,
  type Fault,
  type Limits,
  type Place,
  type Platform,
  type Project,
  personPath,
  projectPath,
  type Resource,
} from "./description.ts";
import type { Documents } from "./documents.ts";
import type { Run } from "./follow.ts";
import { costAt } from "./places.ts";
import type { Versions } from "./ports.ts";

export interface Check {
  state: "ok" | "bad";
  text: string;
}

export interface World {
  who: string;
  today: string;
  documents: Documents;
  description: Description & { platform: Platform };
  versions: ReadonlyMap<string, Versions>;
  runs: readonly Run[];
  projects: Project[];
  components: Component[];
  resources: Resource[];
  endpoints: Endpoint[];
  faults: Fault[];
  mayLook(project: string): boolean;
  mayChange(project: string): boolean;
  mayRetire(project: string): boolean;
  place(id: string): Place;
  project(name: string): Project;
  owned(owner: string): number;
  limitsOf(owner: string): Limits | undefined;
  spent(owner: string): number;
  uncounted(owner: string): string | undefined;
  unowned: boolean;
}

export function worldOf({
  who,
  today,
  documents,
  description,
}: Pick<World, "who" | "today" | "documents" | "description">): World {
  const { platform, people, projects, components, resources, endpoints, faults } = description;

  const right = (name: string) => {
    const project = projects.get(name);
    return project?.owner === who ? "own" : project?.members.get(who);
  };
  const mayChange = (name: string) => right(name) === "own" || right(name) === "change";
  const broken = new Set(faults.map(({ project }) => project));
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
    const person = people.get(owner);
    return person ? person.limits : platform.limits;
  };
  const ownerOf = (name: string) =>
    projects.get(name)?.owner ?? faults.find((one) => one.path === projectPath(name))?.owner;
  const unreadable = (owner: string) => faults.filter((fault) => fault.owner === owner);
  const uncounted = (owner: string) => {
    const mistake = faults.find(
      ({ path, project: name }) =>
        path === personPath(owner) || (name !== undefined && (ownerOf(name) ?? owner) === owner),
    );
    if (!mistake) return undefined;
    const { project: name, path } = mistake;
    return name === undefined || right(name) !== undefined || ownerOf(name) === who
      ? `${path} has a mistake.`
      : ownerOf(name) === undefined
        ? "The file of a project has a mistake, and Atrium cannot tell whose it is."
        : `A file of ${owner} has a mistake.`;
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
    versions: new Map(),
    runs: [],
    projects: [...projects.values()].filter(({ name }) => usable(name)),
    components: myComponents,
    resources: running(resources).filter((thing) => usable(thing.project)),
    endpoints: [...endpoints.values()].filter(
      (one) => one.openTo !== "nobody" && myComponents.some(({ name }) => name === one.to),
    ),
    faults: faults.filter(
      (fault) =>
        fault.owner === who ||
        fault.changers?.includes(who) ||
        (fault.project !== undefined && mayChange(fault.project)),
    ),
    mayLook: (name) => right(name) !== undefined,
    mayChange,
    mayRetire: (name) => right(name) === "own",
    place,
    project,
    owned: (owner) =>
      [...projects.values()].filter((one) => one.owner === owner && !one.retired).length +
      unreadable(owner).length,
    limitsOf,
    spent,
    uncounted,
    unowned: faults.some(({ project: name }) => name !== undefined && ownerOf(name) === undefined),
  };
}

export const repositoryOf = ({ source }: Component) =>
  "repository" in source ? source.repository : undefined;

export const claimsOn = (world: World, repository: string | undefined): Claim[] =>
  world.description.claims.filter(
    (claim) => claim.repository.toLowerCase() === repository?.toLowerCase(),
  );

export const sharing = (world: World, component: Component): string[] => [
  component.name,
  ...claimsOn(world, repositoryOf(component)).map((claim) => claim.component),
];

export const runsNow = ({ description }: World, { project, runs }: Claim) =>
  runs && !description.projects.get(project)?.retired;

export const versionsOf = (world: World, component: Component): Versions =>
  world.versions.get(repositoryOf(component) ?? "") ?? { previews: [], older: [] };

export const goesLive = (world: World, component: Component) =>
  world.place(component.runs).previews && repositoryOf(component) !== undefined;
