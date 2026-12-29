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

export const apiVersion = "atrium.gsuquet.com/v1alpha1";

const partKinds = {
  components: "Component",
  resources: "Resource",
  endpoints: "Endpoint",
} as const;

export type Specs = Readonly<Record<string, Document>>;

type PartFolder = keyof typeof partKinds;
export type PartKind = (typeof partKinds)[PartFolder];

export type Described =
  | { kind: "Platform" | "Person" | "Project"; name: string }
  | { kind: PartKind; name: string; project: string };

export const platformPath = "platform.yaml";
export const personPath = (person: string) => `people/${person}.yaml`;
export const projectPath = (project: string) => `projects/${project}/project.yaml`;
export const partPath = (project: string, folder: PartFolder, name: string) =>
  `projects/${project}/${folder}/${name}.yaml`;

const personFile = /^people\/([^/]+)\.yaml$/;
const projectFile = /^projects\/([^/]+)\/project\.yaml$/;
const partFile = /^projects\/([^/]+)\/(components|resources|endpoints)\/([^/]+)\.yaml$/;

export function describedAt(path: string): Described | undefined {
  if (path === platformPath) return { kind: "Platform", name: "platform" };
  const person = personFile.exec(path)?.[1];
  if (person) return { kind: "Person", name: person };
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
  return fields.section("spec");
}

export function specIn(document: Json | undefined): Document {
  return isDocument(document) && isDocument(document.spec) ? document.spec : {};
}

export function likelySpecIn(document: Json | undefined): Document {
  if (!isDocument(document)) return {};
  if (isDocument(document.spec)) return document.spec;
  const typo = Object.keys(document).find(
    (key) => isAlmost(key, "spec") && isDocument(document[key]),
  );
  return typo === undefined ? document : (document[typo] as Document);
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
