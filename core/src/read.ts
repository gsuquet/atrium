import type {
  Audience,
  Component,
  Endpoint,
  Holder,
  Limits,
  Place,
  Privacy,
  Project,
  Resource,
  Retired,
  Type,
} from "./description.ts";
import { lastChanges, latestRuns } from "./follow.ts";
import { type Following, look, readVersions } from "./look.ts";
import { isObstacle, type Obstacle, specAt } from "./path.ts";
import { canComeBack, versionOf } from "./path-common.ts";
import { canHaveEndpoint } from "./path-endpoint.ts";
import { notReady, previewed } from "./path-versions.ts";
import { costAt } from "./places.ts";
import type { Adapters, Preview, Version } from "./ports.ts";
import { onLive, type Unsettled, unsettled } from "./what-runs.ts";
import { cents, typeNames } from "./words.ts";
import { claimsOn, goesLive, repositoryOf, runsNow, sharing, type World } from "./world.ts";

export interface Runs {
  id: string;
  name: string;
  home: boolean;
}

export type RetiredSeen = Retired & { comesBack: boolean };

export interface PreviewSeen extends Version {
  state: "ready" | "checking" | "stopped";
  why?: string;
  address?: string;
}

export interface VersionsSeen {
  mayMove: boolean;
  live?: Version;
  next?: Version & { state: Unsettled["state"] };
  previews: PreviewSeen[];
  older: (Version & { failed?: true })[];
}

interface PartSeen {
  name: string;
  path: string;
  typeName: string;
  runs: Runs;
  cost: number;
  counts: boolean;
  countsInLimit: boolean;
  retired?: RetiredSeen;
  unsettled?: Unsettled;
}

export interface ComponentSeen extends PartSeen {
  type: Component["type"];
  source: Component["source"];
  uses: string[];
  canHaveEndpoint: boolean;
  versions?: VersionsSeen | "unknown";
}

export interface ResourceSeen extends PartSeen {
  type: Resource["type"];
  gigabytes?: number;
  backups: boolean;
  usedBy: string[];
}

export interface EndpointSeen {
  address: string;
  path: string;
  to: string;
  openTo: Audience;
  unsettled?: Unsettled;
}

export interface ProjectSeen {
  name: string;
  path: string;
  owner: string;
  may: "own" | "change" | "look";
  members: { name: string; may: "change" | "look" }[];
  privacy: Privacy;
  runs: Runs;
  cost: number;
  partlyRead: boolean;
  components: ComponentSeen[];
  resources: ResourceSeen[];
  endpoints: EndpointSeen[];
  retired?: RetiredSeen;
  unsettled?: Unsettled;
}

export interface FaultSeen {
  path: string;
  text: string;
  project?: string;
}

export interface ProjectsSeen {
  projects: ProjectSeen[];
  faults: FaultSeen[];
}

export interface HolderSeen {
  name: string;
  runsPlatform: boolean;
  limits?: Limits;
}

export interface Me extends HolderSeen {
  groups: readonly string[];
  projects: number;
  cost?: number;
}

export interface PlaceSeen extends Runs {
  previews: boolean;
  backups: boolean;
  offers: { type: Type; name: string; cost: number }[];
  components: number;
  resources: number;
}

export interface PlatformSeen {
  places: PlaceSeen[];
  signIn: string;
  people: HolderSeen[];
  groups: HolderSeen[];
  domains: string[];
  first: "cheapest" | "home";
  limits: Limits;
  retiredDays: number;
  faults: FaultSeen[];
}

const byName = (one: { name: string }, other: { name: string }) => (one.name < other.name ? -1 : 1);

const runsOf = ({ id, name, home }: Place): Runs => ({ id, name, home });

const faultSeen = ({ path, text, project }: FaultSeen): FaultSeen => ({
  path,
  text,
  ...(project === undefined ? {} : { project }),
});

const retiredSeen = (world: World, thing: { retired?: Retired }) =>
  thing.retired ? { retired: { ...thing.retired, comesBack: canComeBack(world, thing) } } : {};

const unsettledSeen = ({ runs }: World, thing: string) => {
  const found = unsettled(runs, thing);
  return found ? { unsettled: found } : {};
};

const nameInRuns = (part: Component | Resource) =>
  "uses" in part ? versionOf(part.name) : part.name;

const isGone = ({ runs }: World, { retired }: { retired?: Retired }, thing: string) =>
  retired !== undefined && !unsettled(runs, thing);

const costOf = (world: World, { runs, type }: Component | Resource) =>
  costAt(world.place(runs), [type]);

function counts(world: World, part: Component | Resource): boolean {
  const project = world.project(part.project);
  const stopped =
    isGone(world, project, `project:${project.name}`) || isGone(world, part, nameInRuns(part));
  return !stopped || world.counts(part);
}

function partSeen(world: World, part: Component | Resource): PartSeen {
  return {
    name: part.name,
    path: part.path,
    typeName: typeNames[part.type],
    runs: runsOf(world.place(part.runs)),
    cost: cents(costOf(world, part)),
    counts: counts(world, part),
    countsInLimit: world.counts(part),
    ...retiredSeen(world, part),
    ...unsettledSeen(world, nameInRuns(part)),
  };
}

function previewSeen(preview: Preview): PreviewSeen {
  const { id, name, note, address, checks } = preview;
  const why = notReady(preview);
  const waits = checks === "running" ? "checking" : "stopped";
  return {
    id,
    name,
    note,
    state: why === undefined ? "ready" : waits,
    ...(why === undefined ? {} : { why }),
    ...(address === undefined ? {} : { address }),
  };
}

const showsVersions = (world: World, component: Component) =>
  !component.retired &&
  goesLive(world, component) &&
  claimsOn(world, repositoryOf(component)).every(
    (claim) => !runsNow(world, claim) || world.mayLook(claim.project),
  );

async function versionsSeen(adapters: Adapters, world: World, components: readonly Component[]) {
  const shown = components.filter((component) => showsVersions(world, component));
  const repositories = shown.flatMap((one) => repositoryOf(one) ?? []);
  const found = repositories.length > 0 ? await readVersions(adapters, repositories) : undefined;
  const movable = previewed(world);
  return new Map(
    shown.map((component): [string, VersionsSeen | "unknown"] => {
      if (!found) return [component.name, "unknown"];
      const versions = found.get(repositoryOf(component) ?? "");
      const { live, previews = [], older = [] } = versions ?? {};
      const { runs, next, neverRan } = onLive(
        world.runs,
        component.name,
        sharing(world, component),
        {
          previews,
          older,
          ...(live ? { live } : {}),
        },
      );
      return [
        component.name,
        {
          mayMove: movable.includes(component),
          ...(runs ? { live: runs } : {}),
          ...(next ? { next } : {}),
          previews: previews.map(previewSeen),
          older: older
            .filter(({ id }) => id !== runs?.id)
            .map((version) => ({
              ...version,
              ...(neverRan.has(version.id) ? { failed: true } : {}),
            })),
        },
      ];
    }),
  );
}

function gigabytesOf(world: World, { path }: Resource): { gigabytes?: number } {
  const { gigabytes } = specAt(world, path);
  return typeof gigabytes === "number" ? { gigabytes } : {};
}

const mayOf = (world: World, project: string): ProjectSeen["may"] => {
  if (world.mayRetire(project)) return "own";
  return world.mayChange(project) ? "change" : "look";
};

function projectSeen(
  world: World,
  project: Project,
  versions: ReadonlyMap<string, VersionsSeen | "unknown">,
): ProjectSeen {
  const { name, path, owner, members, privacy, runs } = project;
  const inside = <T extends Component | Resource | Endpoint>(all: ReadonlyMap<string, T>) =>
    [...all.values()].filter((thing) => thing.project === name).sort(byName);
  const components = inside(world.description.components);
  const resources = inside(world.description.resources);
  return {
    name,
    path,
    owner,
    may: mayOf(world, name),
    members: [...members].map(([member, may]) => ({ name: member, may })).sort(byName),
    privacy,
    runs: runsOf(world.place(runs)),
    cost: cents(
      [...components, ...resources]
        .filter((part) => counts(world, part))
        .reduce((sum, part) => sum + costOf(world, part), 0),
    ),
    partlyRead: world.description.faults.some((fault) => fault.project === name),
    components: components.map((component) => {
      const found = versions.get(component.name);
      return {
        ...partSeen(world, component),
        type: component.type,
        source: component.source,
        uses: component.uses,
        canHaveEndpoint: canHaveEndpoint(component),
        ...(found ? { versions: found } : {}),
      };
    }),
    resources: resources.map((resource) => ({
      ...partSeen(world, resource),
      type: resource.type,
      ...gigabytesOf(world, resource),
      backups: world.place(resource.runs).backups,
      usedBy: components
        .filter(({ uses, retired }) => !retired && uses.includes(resource.name))
        .map((component) => component.name),
    })),
    endpoints: inside(world.description.endpoints).map((endpoint) => ({
      address: endpoint.name,
      path: endpoint.path,
      to: endpoint.to,
      openTo: endpoint.openTo,
      ...unsettledSeen(world, endpoint.name),
    })),
    ...retiredSeen(world, project),
    ...unsettledSeen(world, `project:${name}`),
  };
}

export async function projects(
  adapters: Adapters,
  following: Following,
): Promise<ProjectsSeen | Obstacle> {
  const looked = await look(adapters, following);
  if ("obstacle" in looked) return looked.obstacle;
  const runs = await latestRuns(adapters, looked.world, lastChanges);
  if (isObstacle(runs)) return runs;
  const world: World = { ...looked.world, runs };
  const seen = [...world.description.projects.values()].filter(({ name }) => world.mayLook(name));
  const running = new Set(seen.filter(({ retired }) => !retired).map(({ name }) => name));
  const versions = await versionsSeen(
    adapters,
    world,
    [...world.description.components.values()].filter(({ project }) => running.has(project)),
  );
  return {
    projects: seen.sort(byName).map((project) => projectSeen(world, project, versions)),
    faults: world.faults.map(faultSeen),
  };
}

export async function me(adapters: Adapters, following: Following): Promise<Me | Obstacle> {
  const looked = await look(adapters, following);
  if ("obstacle" in looked) return looked.obstacle;
  const { world } = looked;
  const { who } = world;
  const limits = world.limitsOf(who);
  return {
    name: who,
    runsPlatform: world.runsPlatform,
    groups: world.groups,
    ...(limits ? { limits } : {}),
    projects: world.owned(who),
    ...(world.uncounted(who) ? {} : { cost: cents(world.spent(who)) }),
  };
}

const holdersSeen = (holders: ReadonlyMap<string, Holder>): HolderSeen[] =>
  [...holders.values()]
    .map(({ name, runsPlatform, limits }) => ({
      name,
      runsPlatform,
      ...(limits ? { limits } : {}),
    }))
    .sort(byName);

export async function platform(
  adapters: Adapters,
  following: Following,
): Promise<PlatformSeen | Obstacle> {
  const looked = await look(adapters, following);
  if ("obstacle" in looked) return looked.obstacle;
  const {
    people,
    groups,
    projects: all,
    components,
    resources,
    faults,
    platform: file,
  } = looked.world.description;
  if (!looked.world.runsPlatform) {
    return {
      title: "You do not run the platform",
      text: "Ask the people who run it for what you need.",
    };
  }
  const counted = (parts: ReadonlyMap<string, Component | Resource>, place: string) =>
    [...parts.values()].filter(
      ({ runs, retired, project }) => runs === place && !retired && !all.get(project)?.retired,
    ).length;
  const { domains, first, limits, retiredDays, places } = file;
  return {
    places: [...places.values()].map((place) => ({
      ...runsOf(place),
      previews: place.previews,
      backups: place.backups,
      offers: [...place.offers].map(([type, cost]) => ({ type, name: typeNames[type], cost })),
      components: counted(components, place.id),
      resources: counted(resources, place.id),
    })),
    signIn: adapters["sign-in"].tool,
    people: holdersSeen(people),
    groups: holdersSeen(groups),
    domains,
    first,
    limits,
    retiredDays,
    faults: faults.map(faultSeen),
  };
}
