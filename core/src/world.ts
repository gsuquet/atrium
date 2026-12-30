import type {
  Claim,
  Component,
  Description,
  Endpoint,
  Fault,
  Limits,
  Place,
  Platform,
  Project,
  Resource,
} from "./description.ts";
import type { Documents } from "./documents.ts";
import { holderPath, projectPath } from "./files.ts";
import type { Run } from "./follow.ts";
import { asGroup, called, groupIn } from "./owners.ts";
import { costAt, keepsData } from "./places.ts";
import type { Held, Versions } from "./ports.ts";

export interface Check {
  state: "ok" | "bad";
  text: string;
}

export interface World {
  who: string;
  groups: readonly string[];
  today: string;
  documents: Documents;
  description: Description & { platform: Platform };
  claims: ReadonlyMap<string, readonly Claim[]>;
  versions: ReadonlyMap<string, Versions>;
  runs: readonly Run[];
  projects: Project[];
  components: Component[];
  resources: Resource[];
  endpoints: Endpoint[];
  faults: Fault[];
  runsPlatform: boolean;
  owners: readonly string[];
  isMine(owner: string): boolean;
  mayLook(project: string): boolean;
  mayChange(project: string): boolean;
  mayRetire(project: string): boolean;
  place(id: string): Place;
  project(name: string): Project;
  owned(owner: string): number;
  limitsOf(owner: string): Limits | undefined;
  unreadLimits(owner: string): string | undefined;
  counts(part: Component | Resource): boolean;
  spent(owner: string): number;
  uncounted(owner: string): string | undefined;
  unowned: boolean;
}

export function worldOf({
  who,
  groups: mine,
  today,
  documents,
  description,
}: Pick<World, "who" | "groups" | "today" | "documents" | "description">): World {
  const { platform, people, groups, projects, components, resources, endpoints, faults } =
    description;

  const me = new Set([who, ...mine.map(asGroup)]);
  const right = (name: string) => {
    const project = projects.get(name);
    if (!project) return undefined;
    if (me.has(project.owner)) return "own";
    const given = [...project.members].flatMap(([member, may]) => (me.has(member) ? [may] : []));
    return given.includes("change") ? "change" : given[0];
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
    const group = groupIn(owner);
    const holder = group === undefined ? people.get(owner) : groups.get(group);
    return holder ? holder.limits : platform.limits;
  };
  const unreadLimits = (owner: string) =>
    faults.find(({ path }) => path === holderPath(owner))?.path;
  const ownerOf = (name: string) =>
    projects.get(name)?.owner ?? faults.find((one) => one.path === projectPath(name))?.owner;
  const unreadable = (owner: string) => faults.filter((fault) => fault.owner === owner);
  const uncounted = (owner: string) => {
    const mistake = faults.find(
      ({ path, project: name }) =>
        path === holderPath(owner) || (name !== undefined && (ownerOf(name) ?? owner) === owner),
    );
    if (!mistake) return undefined;
    const { project: name, path } = mistake;
    return name === undefined || right(name) !== undefined || me.has(ownerOf(name) ?? "")
      ? `${path} has a mistake.`
      : ownerOf(name) === undefined
        ? "The file of a project has a mistake, and Atrium cannot tell whose it is."
        : `A file of ${called(owner)} has a mistake.`;
  };
  const counts = ({ project: name, type, retired }: Component | Resource) => {
    const ends = retired ?? projects.get(name)?.retired;
    return ends ? keepsData(type) && today <= ends.until : active(name);
  };
  const spent = (owner: string) =>
    [...components.values(), ...resources.values()]
      .filter(counts)
      .filter((thing) => projects.get(thing.project)?.owner === owner)
      .reduce((sum, thing) => sum + costAt(place(thing.runs), [thing.type]), 0);

  return {
    who,
    groups: mine,
    today,
    documents,
    description,
    claims: Map.groupBy(description.claims, ({ repository }) => repository.toLowerCase()),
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
        (fault.owner !== undefined && me.has(fault.owner)) ||
        fault.changers?.some((name) => me.has(name)) ||
        (fault.project !== undefined && mayChange(fault.project)),
    ),
    runsPlatform:
      people.get(who)?.runsPlatform === true ||
      mine.some((group) => groups.get(group)?.runsPlatform === true),
    owners: [who, ...mine.map(asGroup)].filter(
      (owner) =>
        owner === who || groups.has(groupIn(owner) ?? "") || unreadLimits(owner) !== undefined,
    ),
    isMine: (owner) => me.has(owner),
    mayLook: (name) => right(name) !== undefined,
    mayChange,
    mayRetire: (name) => right(name) === "own",
    place,
    project,
    owned: (owner) =>
      [...projects.values()].filter((one) => one.owner === owner && !one.retired).length +
      unreadable(owner).length,
    limitsOf,
    unreadLimits,
    counts,
    spent,
    uncounted,
    unowned: faults.some(({ project: name }) => name !== undefined && ownerOf(name) === undefined),
  };
}

export const repositoryOf = ({ source }: Component) =>
  "repository" in source ? source.repository : undefined;

export const claimsOn = ({ claims }: World, repository = ""): readonly Claim[] =>
  claims.get(repository.toLowerCase()) ?? [];

export const sharing = (world: World, component: Component): string[] => [
  component.name,
  ...claimsOn(world, repositoryOf(component)).map((claim) => claim.component),
];

export const runsNow = ({ description }: World, { project, runs }: Claim) =>
  runs && !description.projects.get(project)?.retired;

type Read = ReadonlyMap<string, Versions>;

export const unreadVersions: Versions = {
  belongsTo: { projects: [], file: "" },
  previews: [],
  older: [],
  isUnread: true,
};

export function whyClosed(read: Read, component: Component): string | undefined {
  const { name, project } = component;
  const found = read.get(repositoryOf(component) ?? "");
  if (!found) {
    return `Atrium has no access to the repository of ${name}. Ask the people who run the platform if it can have it.`;
  }
  if (found.isUnread) {
    return `Atrium could not read the repository of ${name} now. What runs is the same. Try again later.`;
  }
  const { projects, file } = found.belongsTo;
  if (!projects.includes(project)) {
    return `The repository of ${name} does not name ${project} as its project. Add ${project} to ${file} there first.`;
  }
  return found.isUnguarded
    ? `The repository of ${name} does not hold every change to a check on an up-to-date branch. Ask the people who run the platform to set that.`
    : undefined;
}

export function heldIn(read: Read, component: Component): Held {
  const found = read.get(repositoryOf(component) ?? "");
  return found && !whyClosed(read, component) ? found : { previews: [], older: [] };
}

export const versionsOf = ({ versions }: World, component: Component): Held =>
  heldIn(versions, component);

export const goesLive = (world: World, component: Component) =>
  world.place(component.runs).previews && repositoryOf(component) !== undefined;
