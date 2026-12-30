import {
  type Document,
  type Documents,
  type Fields,
  fieldsOf,
  isAlmost,
  isDocument,
  type Json,
  Unreadable,
} from "./documents.ts";
import { asGroup, groupIn } from "./owners.ts";

const apiVersion = "platform.gsuquet.com/v1alpha1";

const partKinds = {
  components: "Component",
  resources: "Resource",
  endpoints: "Endpoint",
  releases: "Release",
} as const;

const typeKinds = { components: "ComponentType", resources: "ResourceType" } as const;

export type Specs = Readonly<Record<string, Document>>;

type PartFolder = keyof typeof partKinds;
type PartKind = (typeof partKinds)[PartFolder];
type TypeFolder = keyof typeof typeKinds;

export type Described =
  | {
      kind: "Platform" | "Person" | "Group" | "Project" | (typeof typeKinds)[TypeFolder];
      name: string;
    }
  | { kind: PartKind; name: string; project: string };

export const platformPath = "platform.yaml";
export const typePath = (folder: TypeFolder, type: string) => `types/${folder}/${type}.yaml`;
export const personPath = (person: string) => `people/${person}.yaml`;
export const groupPath = (group: string) => `groups/${group}.yaml`;
export const projectPath = (project: string) => `projects/${project}/project.yaml`;
export const partPath = (project: string, folder: PartFolder, name: string) =>
  `projects/${project}/${folder}/${name}.yaml`;

export const holderPath = (owner: string) => {
  const group = groupIn(owner);
  return group === undefined ? personPath(owner) : groupPath(group);
};

export const holderAt = (path: string): string | undefined => {
  const described = describedAt(path);
  if (described?.kind === "Person") return described.name;
  return described?.kind === "Group" ? asGroup(described.name) : undefined;
};

const personFile = /^people\/([^/]+)\.yaml$/;
const groupFile = /^groups\/([^/]+)\.yaml$/;
const projectFile = /^projects\/([^/]+)\/project\.yaml$/;
const partFile = /^projects\/([^/]+)\/(components|resources|endpoints|releases)\/([^/]+)\.yaml$/;
const typeFile = /^types\/(components|resources)\/([^/]+)\.yaml$/;

export function describedAt(path: string): Described | undefined {
  if (path === platformPath) return { kind: "Platform", name: "platform" };
  const [, types, type] = typeFile.exec(path) ?? [];
  if (types && type) return { kind: typeKinds[types as TypeFolder], name: type };
  const person = personFile.exec(path)?.[1];
  if (person) return { kind: "Person", name: person };
  const group = groupFile.exec(path)?.[1];
  if (group) return { kind: "Group", name: group };
  const project = projectFile.exec(path)?.[1];
  if (project) return { kind: "Project", name: project };
  const [, owner, folder, name] = partFile.exec(path) ?? [];
  if (!owner || !name) return undefined;
  return { kind: partKinds[folder as PartFolder], name, project: owner };
}

export function specOf(document: Json | undefined, { kind, name }: Described): Fields {
  const fields = fieldsOf(document);
  if (fields.text("apiVersion") !== apiVersion) {
    throw new Unreadable(`apiVersion must be ${apiVersion}`);
  }
  if (fields.text("kind") !== kind) throw new Unreadable(`kind must be ${kind}`);
  if (fields.section("metadata").text("name") !== name) {
    throw new Unreadable(`metadata.name must be ${name}, as in its path`);
  }
  if (!fields.has("spec")) throw new Unreadable("spec is missing");
  const around = document as Document;
  return fieldsOf(around.spec, "spec.", around);
}

export function specIn(document: Json | undefined): Document {
  return isDocument(document) && isDocument(document.spec) ? document.spec : {};
}

function textsIn(value: Json): string[] {
  if (typeof value === "string") return [value];
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(textsIn) : [];
}

export function textsAnywhere(
  value: Json | undefined,
  field: string,
  except: readonly string[] = [],
): string[] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, held]) => {
    if (except.includes(key)) return [];
    return isAlmost(key, field) ? textsIn(held) : textsAnywhere(held, field, except);
  });
}

function fileOf(path: string, spec: Document, held: Json | undefined): Document {
  const described = describedAt(path);
  if (!described) throw new Error(`Atrium keeps no file at ${path}`);
  const { kind, name } = described;
  const around = isDocument(held) ? held : {};
  const metadata = isDocument(around.metadata) ? around.metadata : {};
  return { ...around, apiVersion, kind, metadata: { ...metadata, name }, spec };
}

export const filesOf = (specs: Specs, held: Documents = new Map()): Record<string, Document> =>
  Object.fromEntries(
    Object.entries(specs).map(([path, spec]) => [path, fileOf(path, spec, held.get(path))]),
  );
