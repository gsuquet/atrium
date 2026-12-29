import {
  type Audience,
  type Component,
  type Endpoint,
  type Fault,
  type Platform,
  type Project,
  type Resource,
  type Retired,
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

function endpointFault(
  platform: Platform,
  project: Project,
  component: Component,
  { name, openTo }: Endpoint,
): string | undefined {
  if (!canHaveEndpoint(component)) {
    return `${component.name} does not answer calls, so no address can lead to it`;
  }
  if (!underDomain(platform, name)) {
    return `${name} is not under ${platform.domains.join(" or ")}`;
  }
  return closedTo(project, openTo);
}

const nothing = { components: [], resources: [], endpoints: [] };

export function wantedOn(documents: Documents, place: string, today: string): Wanted {
  const description = readDocuments(documents);
  const { platform, projects } = description;
  const faults = description.faults.map(({ path, project, text }) => ({
    path,
    ...(project === undefined ? {} : { project }),
    text,
  }));
  if (!platform) return { ...nothing, faults };
  if (!platform.places.has(place)) {
    const text = `spec.places has no ${place}, so nothing can run there`;
    return { ...nothing, faults: [...faults, { path: platformPath, text }] };
  }

  const ended = (project: Project | undefined, retired: Retired | undefined) => {
    const end = retired ?? project?.retired;
    return end ? { retired: { until: end.until, over: end.until < today } } : {};
  };

  const isHere = ({ runs }: Component | Resource) => runs === place;
  const components = [...description.components.values()].filter(isHere);
  const here = new Map(components.map((component) => [component.name, component]));
  const endpoints: WantedEndpoint[] = [];
  for (const endpoint of description.endpoints.values()) {
    const { name, path, to } = endpoint;
    const component = here.get(to);
    const project = projects.get(endpoint.project);
    if (!component || !project) continue;
    const openTo = component.retired || project.retired ? "nobody" : endpoint.openTo;
    const text =
      openTo === "nobody" ? undefined : endpointFault(platform, project, component, endpoint);
    if (text !== undefined) faults.push({ path, project: project.name, text });
    endpoints.push({
      address: name,
      project: project.name,
      to,
      openTo,
      ...(isKept(platform, name) ? { kept: true } : {}),
    });
  }

  const broken = new Set(faults.map(({ project }) => project));
  const isWhole = ({ project }: { project: string }) => !broken.has(project);
  return {
    components: components.filter(isWhole).map(({ name, project, type, source, retired }) => ({
      name,
      project,
      type,
      source,
      ...ended(projects.get(project), retired),
    })),
    resources: [...description.resources.values()]
      .filter((resource) => isHere(resource) && isWhole(resource))
      .map(({ name, project, type, retired }) => ({
        name,
        project,
        type,
        ...ended(projects.get(project), retired),
      })),
    endpoints: endpoints.filter(isWhole),
    faults,
  };
}
