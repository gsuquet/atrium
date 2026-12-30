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
} from "./description.ts";
import { endOf, type FaultSeen, faultSeen } from "./description.ts";
import { lastChanges, latestRuns } from "./follow.ts";
import { type Following, look, readVersions } from "./look.ts";
import { isObstacle, type Obstacle, specAt } from "./path.ts";
import { canComeBack, projectThing, versionOf } from "./path-common.ts";
import { canHaveEndpoint } from "./path-endpoint.ts";
import { notReady, previewed } from "./path-versions.ts";
import { costOf, keepsData, lossOf, offerAt } from "./places.ts";
import type { Adapters, Preview, Version } from "./ports.ts";
import type { Offer } from "./types.ts";
import { type Next, onLive, type Unsettled, unsettled } from "./what-runs.ts";
import { cents } from "./words.ts";
import {
  claimsOn,
  goesLive,
  heldIn,
  repositoryOf,
  runsNow,
  sharing,
  type World,
  whyClosed,
} from "./world.ts";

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
  why?: string;
  live?: Version;
  next?: Next;
  previews: PreviewSeen[];
  older: (Version & { failed?: true })[];
}

interface PartSeen {
  name: string;
  path: string;
  typeName: string;
  cost: number;
  counts: boolean;
  countsInLimit: boolean;
  retired?: RetiredSeen;
  unsettled?: Unsettled;
}

export interface ComponentSeen extends PartSeen {
  type: string;
  source: Component["source"];
  runs: Runs;
  uses: string[];
  canHaveEndpoint: boolean;
  versions?: VersionsSeen | "unknown";
}

export interface ResourceSeen extends PartSeen {
  type: string;
  loss?: string;
  gigabytes?: number;
  speaks?: string;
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

export interface ProjectsSeen {
  projects: ProjectSeen[];
  faults: FaultSeen[];
}

export interface Me extends Holder {
  groups: readonly string[];
  projects: number;
  cost?: number;
}

export interface PlaceSeen extends Runs {
  previews: boolean;
  backups: boolean;
  offers: ({ type: string; name: string; keepsData: boolean } & Offer)[];
  components: number;
  resources: number;
}

export interface StorageSeen {
  type: string;
  name: string;
  place?: Runs;
}

export interface KeptSeen {
  name: string;
  project: string;
  type: string;
  typeName: string;
  gigabytes?: number;
  cost: number;
  runs: Runs;
  retired?: true;
}

export interface PlatformSeen {
  places: PlaceSeen[];
  storage: StorageSeen[];
  resources: KeptSeen[];
  signIn: string;
  people: Holder[];
  groups: Holder[];
  domains: string[];
  first: "cheapest" | "home";
  limits: Limits;
  retiredDays: number;
  faults: FaultSeen[];
}

const byName = (one: { name: string }, other: { name: string }) => (one.name < other.name ? -1 : 1);

const runsOf = ({ id, name, home }: Place): Runs => ({ id, name, home });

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

function counts(world: World, part: Component | Resource): boolean {
  const project = world.description.projects.get(part.project);
  const stopped =
    (project && isGone(world, project, projectThing(part.project))) ||
    isGone(world, part, nameInRuns(part));
  return !stopped || world.counts(part);
}

function partSeen(world: World, part: Component | Resource): PartSeen {
  return {
    name: part.name,
    path: part.path,
    typeName: part.type.name,
    cost: cents(costOf(world.place, [part])),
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
      const read = found?.get(repositoryOf(component) ?? "");
      if (!found || read?.isUnread) return [component.name, "unknown"];
      const why = whyClosed(found, component);
      const held = heldIn(found, component);
      const { previews, older } = held;
      const { runs, next, neverRan } = onLive(
        world.runs,
        component.name,
        sharing(world, component),
        held,
      );
      return [
        component.name,
        {
          mayMove: !why && movable.includes(component),
          ...(why ? { why } : {}),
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

function keptSeen(world: World, resource: Resource): KeptSeen {
  const { name, project, type, runs } = resource;
  return {
    name,
    project,
    type: type.id,
    typeName: type.name,
    ...gigabytesOf(world, resource),
    cost: cents(costOf(world.place, [resource])),
    runs: runsOf(world.place(runs)),
    ...(endOf(world.description, resource) ? { retired: true } : {}),
  };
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
      costOf(
        world.place,
        [...components, ...resources].filter((part) => counts(world, part)),
      ),
    ),
    partlyRead: world.description.faults.some((fault) => fault.project === name),
    components: components.map((component) => {
      const found = versions.get(component.name);
      return {
        ...partSeen(world, component),
        type: component.type.id,
        source: component.source,
        runs: runsOf(world.place(component.runs)),
        uses: component.uses,
        canHaveEndpoint: canHaveEndpoint(component),
        ...(found ? { versions: found } : {}),
      };
    }),
    resources: resources.map((resource) => {
      const { speaks, backups } = offerAt(world.place(resource.runs), resource.type);
      const loss = lossOf(resource.type);
      return {
        ...partSeen(world, resource),
        type: resource.type.id,
        ...(loss === undefined ? {} : { loss }),
        ...gigabytesOf(world, resource),
        ...(speaks === undefined ? {} : { speaks }),
        backups,
        usedBy: components
          .filter(({ uses, retired }) => !retired && uses.includes(resource.name))
          .map((component) => component.name),
      };
    }),
    endpoints: inside(world.description.endpoints).map((endpoint) => ({
      address: endpoint.name,
      path: endpoint.path,
      to: endpoint.to,
      openTo: endpoint.openTo,
      ...unsettledSeen(world, endpoint.name),
    })),
    ...retiredSeen(world, project),
    ...unsettledSeen(world, projectThing(name)),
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

const holdersSeen = (holders: ReadonlyMap<string, Holder>) => [...holders.values()].sort(byName);

export async function platform(
  adapters: Adapters,
  following: Following,
): Promise<PlatformSeen | Obstacle> {
  const looked = await look(adapters, following);
  if ("obstacle" in looked) return looked.obstacle;
  const {
    people,
    groups,
    componentTypes,
    resourceTypes,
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
      (part) => part.runs === place && !endOf(looked.world.description, part),
    ).length;
  const { domains, first, limits, retiredDays, places } = file;
  const types = [...componentTypes.values(), ...resourceTypes.values()];
  const offersOf = ({ id }: Place) =>
    types.flatMap((type) => {
      const offer = type.offers.get(id);
      return offer
        ? [{ type: type.id, name: type.name, keepsData: keepsData(type), ...offer }]
        : [];
    });
  return {
    places: [...places.values()].map((place) => {
      const offers = offersOf(place);
      return {
        ...runsOf(place),
        previews: place.previews,
        backups: offers.some((offer) => offer.keepsData && offer.backups),
        offers,
        components: counted(components, place.id),
        resources: counted(resources, place.id),
      };
    }),
    storage: [...resourceTypes.values()].map(({ id, name, keeper }) => {
      const place = places.get(keeper ?? "");
      return { type: id, name, ...(place ? { place: runsOf(place) } : {}) };
    }),
    resources: [...resources.values()]
      .filter((resource) => counts(looked.world, resource))
      .sort(byName)
      .map((resource) => keptSeen(looked.world, resource)),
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
