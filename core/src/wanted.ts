import {
  type Audience,
  type Component,
  endOf,
  type FaultSeen,
  faultSeen,
  type Platform,
  privacies,
  type Resource,
  readDocuments,
} from "./description.ts";
import { type Documents, fieldsOf, isDocument, type Json } from "./documents.ts";
import { describedAt, partPath, platformPath, projectPath, specIn } from "./files.ts";
import { canHaveEndpoint, closedTo, isKept, takenAbove, underDomain } from "./path-endpoint.ts";

export interface Ended {
  until: string;
  over: boolean;
}

export interface WantedComponent {
  name: string;
  project: string;
  type: Component["type"];
  source: Component["source"];
  notOffered?: true;
  elsewhere?: true;
  retired?: Ended;
}

export interface WantedResource {
  name: string;
  project: string;
  type: Resource["type"];
  speaks?: string;
  notOffered?: true;
  retired?: Ended;
}

export interface WantedEndpoint {
  address: string;
  project: string;
  to: string;
  openTo: Audience;
  kept?: true;
  elsewhere?: true;
  under?: string;
}

export interface Wanted {
  components: WantedComponent[];
  resources: WantedResource[];
  endpoints: WantedEndpoint[];
  shut: { name: string; project: string }[];
  retired: string[];
  started: ReadonlyMap<string, string | undefined>;
  faults: FaultSeen[];
}

function endpointFault(platform: Platform, component: Component, address: string) {
  if (!canHaveEndpoint(component)) {
    return `${component.name} does not answer calls, so no address can lead to it`;
  }
  return underDomain(platform, address)
    ? undefined
    : `${address} is not under ${platform.domains.join(" or ")}`;
}

function startIn(document: Json | undefined): { started?: string } | undefined {
  if (!isDocument(document) || !isDocument(document.spec)) return undefined;
  try {
    const fields = fieldsOf(document.spec);
    return fields.has("started") ? { started: fields.moment("started") } : {};
  } catch {
    return undefined;
  }
}

const nothing = {
  components: [],
  resources: [],
  endpoints: [],
  shut: [],
  retired: [],
  started: new Map(),
};

export function wantedOn(documents: Documents, place: string, today: string): Wanted {
  const description = readDocuments(documents);
  const { platform, projects } = description;
  const faults = description.faults
    .filter(({ path, project }) => project !== undefined || path === platformPath)
    .map(faultSeen);
  if (!platform) return { ...nothing, faults };
  const found = platform.places.get(place);
  if (!found) {
    const text = `spec.places has no ${place}, so nothing can run there`;
    return { ...nothing, faults: [...faults, { path: platformPath, text }] };
  }

  const isHere = ({ runs }: Component | Resource) => runs === place;
  const isRetired = (path: string) => (specIn(documents.get(path)).retired ?? null) !== null;
  const ended = (part: Component | Resource) => {
    const end = endOf(description, part);
    if (end) return { retired: { until: end.until, over: end.until < today } };
    return isRetired(projectPath(part.project)) ? { retired: { until: today, over: false } } : {};
  };
  const refusalOf = (project: string, openTo: Audience) => {
    const said = specIn(documents.get(projectPath(project))).privacy;
    const privacy = projects.get(project)?.privacy ?? privacies.find((one) => one === said);
    return privacy && closedTo({ name: project, privacy }, openTo);
  };

  const endpoints: WantedEndpoint[] = [];
  for (const endpoint of [...description.endpoints.values(), ...description.mistaken]) {
    const { name, path, to } = endpoint;
    const named = description.components.get(to);
    const component = named?.project === endpoint.project ? named : undefined;
    const under = takenAbove({ ...description, platform }, name, endpoint.project);
    const wanted = {
      address: name,
      project: endpoint.project,
      to,
      openTo: endpoint.openTo,
      ...(isKept(platform, name) ? { kept: true as const } : {}),
      ...(under === undefined ? {} : { under }),
    };
    const isClosed =
      endpoint.openTo === "nobody" ||
      isRetired(projectPath(endpoint.project)) ||
      isRetired(partPath(endpoint.project, "components", to));
    if (isClosed) {
      endpoints.push({ ...wanted, openTo: "nobody" });
    } else if (component && !isHere(component)) {
      endpoints.push({ ...wanted, openTo: "nobody", elsewhere: true });
    } else {
      const refused = refusalOf(endpoint.project, endpoint.openTo);
      const text = refused ?? (component && endpointFault(platform, component, name));
      if (text !== undefined) faults.push({ path, project: endpoint.project, text });
      endpoints.push(refused === undefined ? wanted : { ...wanted, openTo: "nobody" });
    }
  }

  const named = [...documents.keys()].flatMap((path) => {
    const described = describedAt(path);
    return described?.kind === "Project" ? [{ name: described.name, path }] : [];
  });
  const shut = [...documents.keys()].flatMap((path) => {
    const described = describedAt(path);
    if (described?.kind !== "Component") return [];
    const { name, project } = described;
    if (description.components.get(name)?.path === path) return [];
    return isRetired(path) && !isRetired(projectPath(project)) ? [{ name, project }] : [];
  });

  const components = [...description.components.values()].filter(isHere);
  const resources = [...description.resources.values()].filter(isHere);
  const homeless = new Set([...components, ...resources].map(({ project }) => project));
  for (const { name, path, privacy, retired } of projects.values()) {
    if (privacy === "home" && !retired && !found.home && homeless.has(name)) {
      faults.push({
        path,
        project: name,
        text: `${name} stays at home, so nothing of it can run on ${found.name}`,
      });
    }
  }

  const offered = ({ type }: Component | Resource) =>
    found.offers.has(type) ? {} : { notOffered: true as const };
  return {
    components: [...description.components.values()].flatMap((component) => {
      const { name, project, type, source } = component;
      const end = ended(component);
      if (isHere(component)) return { name, project, type, source, ...offered(component), ...end };
      return end.retired ? { name, project, type, source, elsewhere: true as const, ...end } : [];
    }),
    resources: resources.map((resource) => {
      const { name, project, type } = resource;
      const speaks = found.offers.get(type)?.speaks;
      const language = speaks === undefined ? {} : { speaks };
      return { name, project, type, ...language, ...offered(resource), ...ended(resource) };
    }),
    endpoints,
    shut,
    retired: named.flatMap(({ name, path }) => (isRetired(path) ? [name] : [])),
    started: new Map(
      named.flatMap(({ name, path }) => {
        const start = startIn(documents.get(path));
        return start ? [[name, start.started] as const] : [];
      }),
    ),
    faults,
  };
}
