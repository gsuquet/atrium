import {
  type Documents,
  type Fields,
  fieldsOf,
  isAlmost,
  type Json,
  Unreadable,
} from "./documents.ts";

export const componentTypes = ["web-app", "service", "background-job", "scheduled-task"] as const;
export const resourceTypes = ["database", "file-storage", "queue", "cache"] as const;
const privacies = ["home", "private", "public"] as const;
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

export interface Place {
  id: string;
  name: string;
  home: boolean;
  previews: boolean;
  backups: boolean;
  images: boolean;
  offers: ReadonlyMap<Type, number>;
}

export interface Platform {
  domains: string[];
  first: "cheapest" | "home";
  limits: Limits;
  retiredDays: number;
  notRetired: string[];
  places: ReadonlyMap<string, Place>;
}

export interface Person {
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

export interface Claim {
  project: string;
  component: string;
  repository: string;
  runs: boolean;
}

export interface Description {
  platform?: Platform;
  people: ReadonlyMap<string, Person>;
  projects: ReadonlyMap<string, Project>;
  components: ReadonlyMap<string, Component>;
  resources: ReadonlyMap<string, Resource>;
  endpoints: ReadonlyMap<string, Endpoint>;
  taken: ReadonlySet<string>;
  faults: Fault[];
  claims: Claim[];
}

export const platformPath = "platform.yaml";
export const personPath = (person: string) => `people/${person}.yaml`;
export const projectPath = (project: string) => `projects/${project}/project.yaml`;
export const partPath = (
  project: string,
  kind: "components" | "resources" | "endpoints",
  name: string,
) => `projects/${project}/${kind}/${name}.yaml`;

const personFile = /^people\/([^/]+)\.yaml$/;
const projectFile = /^projects\/([^/]+)\/project\.yaml$/;
const partFile = /^projects\/([^/]+)\/(components|resources|endpoints)\/([^/]+)\.yaml$/;

const limitsOf = (fields: Fields): Limits => ({
  projects: fields.number("projects"),
  cost: fields.number("cost"),
});

function platformOf(fields: Fields): Platform {
  const places = fields.section("places");
  return {
    domains: fields.texts("domains").map((domain) => domain.toLowerCase()),
    first: fields.oneOf("first", ["cheapest", "home"]),
    limits: limitsOf(fields.section("limits")),
    retiredDays: fields.whole("retired-days", 3650),
    notRetired: fields.texts("not-retired"),
    places: new Map(
      places.keys().map((id) => {
        const place = places.section(id);
        const offers = place.section("offers");
        const offered = [...componentTypes, ...resourceTypes].filter((type) => offers.has(type));
        return [
          id,
          {
            id,
            name: place.text("name"),
            home: place.flag("home"),
            previews: place.flag("previews"),
            backups: place.flag("backups"),
            images: place.flag("images"),
            offers: new Map(offered.map((type) => [type, offers.number(type)])),
          },
        ];
      }),
    ),
  };
}

function personOf(name: string, fields: Fields, platform: Platform | undefined): Person {
  const runsPlatform = fields.flag("runs-platform");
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
    throw new Unreadable(`runs is “${runs}”, and the platform does not have it`);
  }
  return runs;
}

function retiredOf(fields: Fields): { retired?: Retired } {
  if (!fields.has("retired")) return {};
  const retired = fields.section("retired");
  return {
    retired: { on: retired.day("on"), until: retired.day("until"), by: retired.text("by") },
  };
}

export function repositoryAt(address: string): string {
  const [host = "", ...path] = address
    .trim()
    .replace(/^git@([^:/]+):/i, "$1/")
    .replace(/^(https?|ssh):\/\/(git@)?/i, "")
    .split("/");
  const name = path.join("/").replace(/\/$/, "");
  return [
    host
      .toLowerCase()
      .replace(/:(443|80|22)$/, "")
      .replace(/\.$/, ""),
    name.replace(/(\.git)+$/i, ""),
  ].join("/");
}

function sourceOf(fields: Fields): Component["source"] {
  if (fields.has("repository")) return { repository: repositoryAt(fields.text("repository")) };
  if (fields.has("image")) return { image: fields.text("image") };
  throw new Unreadable("repository or image is missing");
}

function ownerIn(document: Json | undefined): string | undefined {
  if (typeof document !== "object" || document === null || !("owner" in document)) return undefined;
  return typeof document.owner === "string" ? document.owner : undefined;
}

function changersIn(document: Json | undefined): string[] {
  if (typeof document !== "object" || document === null || !("members" in document)) return [];
  return Object.entries(document.members ?? {}).flatMap(([name, may]) =>
    may === "change" ? [name] : [],
  );
}

function claimsIn(document: Json | undefined) {
  if (typeof document !== "object" || document === null) return [];
  const runs = !("retired" in document) || document.retired === null;
  return Object.entries(document).flatMap(([key, value]) =>
    typeof value === "string" && isAlmost(key.toLowerCase(), "repository")
      ? [{ repository: repositoryAt(value), runs }]
      : [],
  );
}

const strayFile = /^projects\/([^/]+)\/.*\.ya?ml$/;

const byProject = (one: string, other: string) => {
  const [first, second] = [one, other].map((path) => path.replaceAll("/", "\0")) as [
    string,
    string,
  ];
  if (first === second) return 0;
  return first < second ? -1 : 1;
};

export function readDocuments(documents: Documents): Description {
  const faults: Fault[] = [];
  const read = <T>(path: string, project: string | undefined, make: (fields: Fields) => T) => {
    try {
      if (!documents.has(path)) throw new Unreadable("it is missing");
      return make(fieldsOf(documents.get(path)));
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error;
      const isProject = projectFile.test(path);
      const owner = isProject ? ownerIn(documents.get(path)) : undefined;
      const changers = isProject ? changersIn(documents.get(path)) : [];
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

  const componentIn = (project: string, name: string) => {
    if (documents.has(partPath(project, "components", name))) return name;
    throw new Unreadable(`to is “${name}”, and ${project} has no such component`);
  };

  const platform = read(platformPath, undefined, platformOf);
  const people = new Map<string, Person>();
  const projects = new Map<string, Project>();
  const components = new Map<string, Component>();
  const resources = new Map<string, Resource>();
  const endpoints = new Map<string, Endpoint>();
  const taken = new Set<string>();
  const claims: Claim[] = [];
  const mentioned = new Set<string>();

  for (const path of [...documents.keys()].sort(byProject)) {
    const person = personFile.exec(path)?.[1];
    if (person) {
      const found = read(path, undefined, (fields) => personOf(person, fields, platform));
      if (found) people.set(person, found);
      continue;
    }
    const [, owner = projectFile.exec(path)?.[1], kind, name = ""] = partFile.exec(path) ?? [];
    if (!owner) {
      const project = strayFile.exec(path)?.[1];
      if (!project) continue;
      mentioned.add(project);
      faults.push({ path, project, text: "Atrium does not know this kind of file here" });
      continue;
    }
    mentioned.add(owner);
    taken.add(`project ${owner}`);
    if (!kind) continue;
    const part = { name, path, project: owner };
    const used = (kind === "endpoints" ? `endpoint ${name}` : name).toLowerCase();
    const twice = taken.has(used);
    taken.add(used);
    const add = <T>(to: Map<string, T>, make: (fields: Fields) => T) => {
      const found = read(path, owner, (fields) => {
        if (twice) throw new Unreadable(`the name ${name} is used twice`);
        return make(fields);
      });
      if (found) to.set(name, found);
    };
    if (kind === "components") {
      const found = claimsIn(documents.get(path));
      claims.push(...found.map((claim) => ({ project: owner, component: name, ...claim })));
      add(components, (fields) => ({
        ...part,
        type: fields.oneOf("type", componentTypes),
        source: sourceOf(fields),
        uses: fields.texts("uses"),
        runs: placeOf(fields, platform),
        ...retiredOf(fields),
      }));
    } else if (kind === "resources") {
      add(resources, (fields) => ({
        ...part,
        type: fields.oneOf("type", resourceTypes),
        runs: placeOf(fields, platform),
        ...retiredOf(fields),
      }));
    } else {
      add(endpoints, (fields) => ({
        ...part,
        to: componentIn(owner, fields.text("to")),
        openTo: fields.oneOf("open-to", audiences),
      }));
    }
  }

  for (const name of mentioned) {
    const path = projectPath(name);
    const found = read(path, name, (fields): Project => {
      const members = fields.section("members");
      return {
        name,
        path,
        owner: fields.text("owner"),
        members: new Map(
          members.keys().map((member) => [member, members.oneOf(member, ["look", "change"])]),
        ),
        privacy: fields.oneOf("privacy", privacies),
        runs: placeOf(fields, platform),
        ...retiredOf(fields),
      };
    });
    if (found) projects.set(name, found);
  }

  return { platform, people, projects, components, resources, endpoints, taken, faults, claims };
}
