import { type Documents, type Fields, isDocument, type Json, Unreadable } from "./documents.ts";
import {
  type Described,
  describedAt,
  groupPath,
  holderAt,
  holderPath,
  partPath,
  platformPath,
  projectPath,
  specIn,
  specOf,
  textsAnywhere,
} from "./files.ts";
import { asGroup, groupIn, isGroupWord, meant, readName } from "./owners.ts";
import { lower, typeNames } from "./words.ts";

export const componentTypes = ["web-app", "service", "background-job", "scheduled-task"] as const;
export const resourceTypes = ["database", "file-storage", "queue", "cache"] as const;
export const privacies = ["home", "private", "public"] as const;
const audiences = ["projects", "platform", "sign-in", "internet", "nobody"] as const;

export type ComponentType = (typeof componentTypes)[number];
export type ResourceType = (typeof resourceTypes)[number];
export type Type = ComponentType | ResourceType;
export type Privacy = (typeof privacies)[number];
export type Audience = (typeof audiences)[number];

export interface Limits {
  projects: number;
  cost: number;
}

export interface Offer {
  cost: number;
  largest?: number;
  speaks?: string;
  backups: boolean;
}

export interface Place {
  id: string;
  name: string;
  home: boolean;
  previews: boolean;
  backups: boolean;
  images: boolean;
  offers: ReadonlyMap<Type, Offer>;
}

export interface Platform {
  domains: string[];
  first: "cheapest" | "home";
  limits: Limits;
  retiredDays: number;
  notRetired: string[];
  reserved: string[];
  places: ReadonlyMap<string, Place>;
  resources: ReadonlyMap<ResourceType, string>;
}

export interface Holder {
  name: string;
  runsPlatform: boolean;
  limits?: Limits;
}

export interface Retired {
  on: string;
  until: string;
  by: string;
}

export interface Project {
  name: string;
  path: string;
  owner: string;
  members: ReadonlyMap<string, "look" | "change">;
  privacy: Privacy;
  runs: string;
  started?: string;
  retired?: Retired;
}

interface Part {
  name: string;
  path: string;
  project: string;
}

export interface Component extends Part {
  type: ComponentType;
  source: { repository: string } | { image: string };
  uses: string[];
  runs: string;
  retired?: Retired;
}

export interface Resource extends Part {
  type: ResourceType;
  runs: string;
  retired?: Retired;
}

export interface Endpoint extends Part {
  to: string;
  openTo: Audience;
}

export interface Fault {
  path: string;
  project?: string;
  owner?: string;
  changers?: string[];
  text: string;
}

export type FaultSeen = Pick<Fault, "path" | "project" | "text">;

export const faultSeen = ({ path, project, text }: Fault): FaultSeen => ({
  path,
  ...(project === undefined ? {} : { project }),
  text,
});

export interface Claim {
  project: string;
  component: string;
  repository: string;
  runs: boolean;
}

export interface Description {
  platform?: Platform;
  people: ReadonlyMap<string, Holder>;
  groups: ReadonlyMap<string, Holder>;
  holderFor(owner: string): string;
  projects: ReadonlyMap<string, Project>;
  components: ReadonlyMap<string, Component>;
  resources: ReadonlyMap<string, Resource>;
  endpoints: ReadonlyMap<string, Endpoint>;
  mistaken: readonly Endpoint[];
  taken: ReadonlySet<string>;
  faults: Fault[];
  claims: Claim[];
}

const limitsOf = (fields: Fields): Limits => ({
  projects: fields.number("projects"),
  cost: fields.number("cost"),
});

export const isAddress = (value: string) =>
  value.length <= 253 &&
  value.includes(".") &&
  value.split(".").every((label) => /^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(label));

function reservedIn(fields: Fields): string[] {
  const reserved = fields.texts("reserved").map((address) => address.toLowerCase());
  const wrong = reserved.find((address) => !isAddress(address));
  if (wrong !== undefined) {
    throw new Unreadable(`spec.reserved holds “${wrong}”, which is not an address`);
  }
  return reserved;
}

function offerOf(offers: Fields, type: Type, backups: boolean): Offer {
  if (!offers.holdsFields(type)) return { cost: offers.number(type), backups };
  const offer = offers.section(type);
  const largest = offer.has("largest") ? offer.number("largest") : undefined;
  if (largest === 0) {
    throw new Unreadable(`${offers.pathOf(type)}.largest must be more than zero`);
  }
  return {
    cost: offer.number("cost"),
    ...(largest === undefined ? {} : { largest }),
    ...(offer.has("speaks") ? { speaks: offer.text("speaks") } : {}),
    backups: offer.has("backups") ? offer.flag("backups") : backups,
  };
}

function placeIn(id: string, place: Fields): Place {
  const offers = place.section("offers");
  const backups = place.flag("backups");
  return {
    id,
    name: place.text("name"),
    home: place.flag("home"),
    previews: place.flag("previews"),
    backups,
    images: place.flag("images"),
    offers: new Map(
      [...componentTypes, ...resourceTypes]
        .filter((type) => offers.has(type))
        .map((type) => [type, offerOf(offers, type, backups)]),
    ),
  };
}

function checkLanguages(all: Fields, places: Platform["places"]) {
  for (const type of resourceTypes) {
    const offering = [...places.values()].filter(({ offers }) => offers.has(type));
    const speaking = offering.filter(({ offers }) => offers.get(type)?.speaks !== undefined);
    const written = new Map<string, Place>();
    for (const place of speaking.length > 0 ? offering : []) {
      const field = `${all.pathOf(place.id)}.offers.${type}.speaks`;
      const speaks = place.offers.get(type)?.speaks;
      if (speaks === undefined) {
        throw new Unreadable(`${field} is missing, and the offer of ${speaking[0]?.id} has it`);
      }
      const before = written.get(speaks.toLowerCase()) ?? place;
      const same = before.offers.get(type)?.speaks;
      if (same !== speaks) {
        throw new Unreadable(`${field} is “${speaks}”, and ${before.id} writes it “${same}”`);
      }
      written.set(speaks.toLowerCase(), before);
    }
  }
}

function resourcesIn(fields: Fields, places: Platform["places"]): Platform["resources"] {
  const resources = fields.section("resources");
  return new Map(
    resourceTypes
      .filter((type) => resources.has(type))
      .map((type) => {
        const id = resources.text(type);
        const place = places.get(id);
        const said = `spec.resources.${type} is “${id}”, and`;
        if (!place) throw new Unreadable(`${said} the platform does not have it`);
        if (!place.offers.has(type)) {
          throw new Unreadable(`${said} that place offers no ${lower(typeNames[type])}`);
        }
        return [type, id];
      }),
  );
}

function platformOf(fields: Fields): Platform {
  const all = fields.section("places");
  const places = new Map(all.keys().map((id) => [id, placeIn(id, all.section(id))]));
  checkLanguages(all, places);
  return {
    domains: fields.texts("domains").map((domain) => domain.toLowerCase()),
    first: fields.oneOf("first", ["cheapest", "home"]),
    limits: limitsOf(fields.section("limits")),
    retiredDays: fields.whole("retiredDays", 3650),
    notRetired: fields.texts("notRetired"),
    reserved: reservedIn(fields),
    places,
    resources: resourcesIn(fields, places),
  };
}

function holderOf(name: string, fields: Fields, platform: Platform | undefined): Holder {
  const runsPlatform = fields.flag("runsPlatform");
  if (fields.has("limits")) {
    return { name, runsPlatform, limits: limitsOf(fields.section("limits")) };
  }
  return runsPlatform || !platform
    ? { name, runsPlatform }
    : { name, runsPlatform, limits: platform.limits };
}

function placeOf(fields: Fields, platform: Platform | undefined): string {
  const runs = fields.text("runs");
  if (platform && !platform.places.has(runs)) {
    throw new Unreadable(`spec.runs is “${runs}”, and the platform does not have it`);
  }
  return runs;
}

function retiredOf(fields: Fields): { retired?: Retired } {
  if (!fields.has("retired")) return {};
  const retired = fields.section("retired");
  return {
    retired: { on: retired.day("since"), until: retired.day("until"), by: retired.text("by") },
  };
}

function hostIn(text: string): string {
  let end = text.length;
  for (;;) {
    while (end > 0 && text[end - 1] === ".") end -= 1;
    const colon = end > 0 ? text.lastIndexOf(":", end - 1) : -1;
    if (colon >= 0 && /^0*(443|80|22)$/.test(text.slice(colon + 1, end))) end = colon;
    else return text.slice(0, end).toLowerCase();
  }
}

function nameIn(text: string): string {
  let end = text.length;
  for (;;) {
    if (end > 0 && text[end - 1] === "/") end -= 1;
    else if (text.slice(Math.max(0, end - 4), end).toLowerCase() === ".git") end -= 4;
    else return text.slice(0, end);
  }
}

export function repositoryAt(address: string): string {
  const [host = "", ...path] = address
    .trim()
    .replace(/^[^:/@]+@([^:/]+):(?!\d+\/)/, "$1/")
    .replace(/^[a-z+]+:\/\//i, "")
    .replace(/^[^/@]*@/, "")
    .split("/");
  return `${hostIn(host)}/${nameIn(path.join("/").replace(/^\/+/, ""))}`;
}

function sourceOf(fields: Fields): Component["source"] {
  if (fields.has("repository")) return { repository: repositoryAt(fields.text("repository")) };
  if (fields.has("image")) return { image: fields.text("image") };
  throw new Unreadable("spec.repository or spec.image is missing");
}

function ownerIn(document: Json | undefined): string | undefined {
  const { owner } = specIn(document);
  if (typeof owner === "string" && owner !== "") return meant(owner);
  if (isDocument(owner)) {
    const [[key, name] = [], ...more] = Object.entries(owner);
    if (key === undefined || typeof name !== "string" || more.length > 0) return undefined;
    if (isGroupWord(key)) return meant(asGroup(name));
    return key === "name" ? meant(name) : undefined;
  }
  const named = textsAnywhere(document, "owner", ["metadata", "members"]).filter(Boolean);
  const [one, ...others] = new Set(named);
  return others.length === 0 ? one : undefined;
}

function changersIn(document: Json | undefined): string[] {
  const members = specIn(document).members ?? (isDocument(document) ? document.members : {});
  return Object.entries(members ?? {}).flatMap(([name, may]) => {
    const known = may === "change" ? meant(name) : undefined;
    return known === undefined ? [] : [known];
  });
}

function claimedBy(component: Component | undefined, document: Json | undefined): string[] {
  if (!component) return textsAnywhere(document, "repository").map(repositoryAt);
  return "repository" in component.source ? [component.source.repository] : [];
}

const projectOf = (described: Described) =>
  "project" in described ? described.project : undefined;

const strayHolder = /^(people|groups)\/.*\.ya?ml$/;
const strayFile = /^projects\/([^/]+)\/.*\.ya?ml$/;

const byProject = (one: string, other: string) => {
  const [first, second] = [one, other].map((path) => path.replaceAll("/", "\0")) as [
    string,
    string,
  ];
  if (first === second) return 0;
  return first < second ? -1 : 1;
};

function holdersIn(documents: Documents): Description["holderFor"] {
  const all = [...documents.keys()].flatMap((path) => holderAt(path) ?? []);
  const exact = new Set(all);
  const anyCase = new Map(all.map((holder) => [holder.toLowerCase(), holder]));
  return (owner) => (exact.has(owner) ? owner : (anyCase.get(owner.toLowerCase()) ?? owner));
}

export function readDocuments(documents: Documents): Description {
  const faults: Fault[] = [];
  const holderFor = holdersIn(documents);
  const read = <T>(path: string, described: Described, make: (fields: Fields) => T) => {
    const { kind, name } = described;
    try {
      if (!documents.has(path)) throw new Unreadable("it is missing");
      return make(specOf(documents.get(path), described));
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error;
      const written = kind === "Project" ? ownerIn(documents.get(path)) : undefined;
      const owner = written === undefined ? undefined : holderFor(written);
      const project = kind === "Project" ? name : projectOf(described);
      const changers = kind === "Project" ? changersIn(documents.get(path)) : [];
      faults.push({
        path,
        ...(project === undefined ? {} : { project }),
        ...(owner === undefined ? {} : { owner }),
        ...(changers.length > 0 ? { changers } : {}),
        text: error.message,
      });
      return undefined;
    }
  };

  const platform = read(platformPath, { kind: "Platform", name: "platform" }, platformOf);
  const people = new Map<string, Holder>();
  const groups = new Map<string, Holder>();
  const projects = new Map<string, Project>();
  const components = new Map<string, Component>();
  const resources = new Map<string, Resource>();
  const endpoints = new Map<string, Endpoint>();
  const mistaken: Endpoint[] = [];
  const taken = new Set<string>();
  const claims: Claim[] = [];
  const mentioned = new Set<string>();

  const isOwn = (project: string, folder: "components" | "resources", name: string) =>
    documents.has(partPath(project, folder, name)) &&
    ((components.get(name) ?? resources.get(name))?.project ?? project) === project;
  const componentIn = (project: string, name: string) => {
    if (isOwn(project, "components", name)) return name;
    throw new Unreadable(`spec.to is “${name}”, and ${project} has no such component`);
  };
  const usedIn = (project: string, names: readonly string[]) => {
    const missing = names.find((name) => !isOwn(project, "resources", name));
    if (missing === undefined) return [...names];
    throw new Unreadable(`spec.uses names “${missing}”, and ${project} has no such resource`);
  };

  for (const path of [...documents.keys()].sort(byProject)) {
    const described = describedAt(path);
    if (!described) {
      const text = "Atrium does not know this kind of file here";
      const project = strayFile.exec(path)?.[1];
      if (project) {
        mentioned.add(project);
        faults.push({ path, project, text });
      } else if (strayHolder.test(path)) faults.push({ path, text });
      continue;
    }
    if (described.kind === "Platform") continue;
    const { kind, name } = described;
    if (kind === "Person" || kind === "Group") {
      const found = read(path, described, (fields) => holderOf(name, fields, platform));
      if (found) (kind === "Person" ? people : groups).set(name, found);
      continue;
    }
    const owner = "project" in described ? described.project : name;
    mentioned.add(owner);
    taken.add(`project ${owner}`);
    if (kind === "Project") continue;
    const part = { name, path, project: owner };
    const used = (kind === "Endpoint" ? `endpoint ${name}` : name).toLowerCase();
    const twice = taken.has(used);
    taken.add(used);
    const add = <T>(to: Map<string, T>, make: (fields: Fields) => T) => {
      const found = read(path, described, (fields) => {
        if (twice) throw new Unreadable(`the name ${name} is used twice`);
        return make(fields);
      });
      if (found) to.set(name, found);
    };
    if (kind === "Component") {
      add(components, (fields) => ({
        ...part,
        type: fields.oneOf("type", componentTypes),
        source: sourceOf(fields),
        uses: usedIn(owner, fields.texts("uses")),
        runs: placeOf(fields, platform),
        ...retiredOf(fields),
      }));
      const document = documents.get(path);
      const made = twice ? undefined : components.get(name);
      const runs = !isDocument(specIn(document).retired);
      for (const repository of new Set(claimedBy(made, document))) {
        claims.push({ project: owner, component: name, repository, runs });
      }
    } else if (kind === "Resource") {
      add(resources, (fields) => ({
        ...part,
        type: fields.oneOf("type", resourceTypes),
        runs: placeOf(fields, platform),
        ...retiredOf(fields),
      }));
    } else {
      add(endpoints, (fields) => {
        if (!isAddress(name)) throw new Unreadable(`${name} is not an address`);
        return {
          ...part,
          to: componentIn(owner, fields.text("to")),
          openTo: fields.oneOf("openTo", audiences),
        };
      });
      const { to, openTo } = specIn(documents.get(path));
      const audience = audiences.find((one) => one === openTo);
      if (endpoints.get(name)?.path !== path && isAddress(name) && audience) {
        mistaken.push({ ...part, to: typeof to === "string" ? to : "", openTo: audience });
      }
    }
  }

  const ownerOf = (fields: Fields) => {
    const owner = readName(fields.text("owner"), "spec.owner");
    const holder = holderFor(owner);
    if (holder !== owner) {
      throw new Unreadable(
        `spec.owner is “${owner}”, and the file with its limits is ${holderPath(holder)}`,
      );
    }
    const group = groupIn(owner);
    if (group === undefined) return owner;
    const path = groupPath(group);
    if (describedAt(path)?.kind !== "Group") {
      throw new Unreadable(`spec.owner is “${owner}”, and the name of a group has no / in it`);
    }
    if (!documents.has(path)) {
      throw new Unreadable(`spec.owner is “${owner}”, and ${path} is missing`);
    }
    return owner;
  };

  for (const name of mentioned) {
    const path = projectPath(name);
    const found = read(path, { kind: "Project", name }, (fields): Project => {
      const members = fields.section("members");
      return {
        name,
        path,
        owner: ownerOf(fields),
        members: new Map(
          members
            .keys()
            .map((member) => [
              readName(member, "a name in spec.members"),
              members.oneOf(member, ["look", "change"]),
            ]),
        ),
        privacy: fields.oneOf("privacy", privacies),
        runs: placeOf(fields, platform),
        ...(fields.has("started") ? { started: fields.moment("started") } : {}),
        ...retiredOf(fields),
      };
    });
    if (found) projects.set(name, found);
  }

  return {
    platform,
    people,
    groups,
    holderFor,
    projects,
    components,
    resources,
    endpoints,
    mistaken,
    taken,
    faults,
    claims,
  };
}

export const repositoriesIn = (documents: Documents): string[] => [
  ...new Set(readDocuments(documents).claims.map(({ repository }) => repository)),
];

export const endOf = (
  { projects }: Pick<Description, "projects">,
  { project, retired }: Pick<Component | Resource, "project" | "retired">,
) => retired ?? projects.get(project)?.retired;
