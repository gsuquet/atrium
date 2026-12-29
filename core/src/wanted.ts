import {
  type Audience,
  type Component,
  type Fault,
  type Platform,
  type Resource,
  readDocuments,
} from "./description.ts";
import type { Documents } from "./documents.ts";
import { platformPath } from "./files.ts";
import { canHaveEndpoint, closedTo, isKept, underDomain } from "./path-endpoint.ts";

export interface Ended {
  until: string;
  over: boolean;
}

export interface WantedComponent {
  name: string;
  project: string;
  type: Component["type"];
  source: Component["source"];
  retired?: Ended;
}

export interface WantedResource {
  name: string;
  project: string;
  type: Resource["type"];
  retired?: Ended;
}

export interface WantedEndpoint {
  address: string;
  project: string;
  to: string;
  openTo: Audience;
  kept?: true;
}

export interface Wanted {
  components: WantedComponent[];
  resources: WantedResource[];
  endpoints: WantedEndpoint[];
  faults: Pick<Fault, "path" | "project" | "text">[];
}

function endpointFault(platform: Platform, component: Component, address: string) {
  if (!canHaveEndpoint(component)) {
    return `${component.name} does not answer calls, so no address can lead to it`;
  }
  return underDomain(platform, address)
    ? undefined
    : `${address} is not under ${platform.domains.join(" or ")}`;
}

const nothing = { components: [], resources: [], endpoints: [] };

export function wantedOn(documents: Documents, place: string, today: string): Wanted {
  const description = readDocuments(documents);
  const { platform, projects } = description;
  const faults = description.faults
    .filter(({ path, project }) => project !== undefined || path === platformPath)
    .map(({ path, project, text }) => ({
      path,
      ...(project === undefined ? {} : { project }),
      text,
    }));
  if (!platform) return { ...nothing, faults };
  const found = platform.places.get(place);
  if (!found) {
    const text = `spec.places has no ${place}, so nothing can run there`;
    return { ...nothing, faults: [...faults, { path: platformPath, text }] };
  }

  const isHere = ({ runs }: Component | Resource) => runs === place;
  const ended = ({ project, retired }: Component | Resource) => {
    const end = retired ?? projects.get(project)?.retired;
    return end ? { retired: { until: end.until, over: end.until < today } } : {};
  };

  const endpoints: WantedEndpoint[] = [];
  for (const endpoint of description.endpoints.values()) {
    const { name, path, to } = endpoint;
    const component = description.components.get(to);
    const project = projects.get(endpoint.project);
    const wanted = {
      address: name,
      project: endpoint.project,
      to,
      ...(isKept(platform, name) ? { kept: true as const } : {}),
    };
    const isClosed = endpoint.openTo === "nobody" || project?.retired || component?.retired;
    if (isClosed) endpoints.push({ ...wanted, openTo: "nobody" });
    if (isClosed || !component || !project || !isHere(component)) continue;
    const refused = closedTo(project, endpoint.openTo);
    const text = refused ?? endpointFault(platform, component, name);
    if (text !== undefined) faults.push({ path, project: project.name, text });
    endpoints.push({ ...wanted, openTo: refused === undefined ? endpoint.openTo : "nobody" });
  }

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

  const broken = new Set(faults.map(({ project }) => project));
  const isWhole = ({ project }: { project: string }) => !broken.has(project);
  return {
    components: components
      .map((component): WantedComponent => {
        const { name, project, type, source } = component;
        return { name, project, type, source, ...ended(component) };
      })
      .filter((component) => component.retired || isWhole(component)),
    resources: resources.filter(isWhole).map((resource) => {
      const { name, project, type } = resource;
      return { name, project, type, ...ended(resource) };
    }),
    endpoints: endpoints.filter((endpoint) => endpoint.openTo === "nobody" || isWhole(endpoint)),
    faults,
  };
}
