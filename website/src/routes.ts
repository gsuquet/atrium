import { type Component, lazy } from "solid-js";
import type { Section } from "./components/Navigation.tsx";
import { Path } from "./pages/Path.tsx";
import { match, type Params } from "./router.ts";

export interface PageProps {
  params: Params;
  tab?: string;
}

interface Route {
  pattern: string;
  page: Component<PageProps> & { preload?: () => Promise<unknown> };
  section?: Section;
  tab?: string;
  onAPath?: true;
}

const Home = lazy(async () => ({ default: (await import("./pages/Home.tsx")).Home }));
const Project = lazy(async () => ({ default: (await import("./pages/Project.tsx")).Project }));
const Paths = lazy(async () => ({ default: (await import("./pages/Paths.tsx")).Paths }));
const Change = lazy(async () => ({ default: (await import("./pages/Change.tsx")).Change }));
const Projects = lazy(async () => ({ default: (await import("./pages/Projects.tsx")).Projects }));
const Settings = lazy(async () => ({ default: (await import("./pages/Settings.tsx")).Settings }));
const OneComponent = lazy(async () => ({
  default: (await import("./pages/Component.tsx")).ComponentPage,
}));
const Resource = lazy(async () => ({ default: (await import("./pages/Resource.tsx")).Resource }));
const Endpoint = lazy(async () => ({ default: (await import("./pages/Endpoint.tsx")).Endpoint }));
const Activity = lazy(async () => ({ default: (await import("./pages/Activity.tsx")).Activity }));
const You = lazy(async () => ({ default: (await import("./pages/You.tsx")).You }));
const Platform = lazy(async () => ({ default: (await import("./pages/Platform.tsx")).Platform }));
const Place = lazy(async () => ({ default: (await import("./pages/Place.tsx")).Place }));
const Person = lazy(async () => ({ default: (await import("./pages/Person.tsx")).Person }));

export const usualPages = [Home, Project];

const tabbed = (route: Route, ...tabs: string[]): Route[] => [
  route,
  ...tabs.map((tab) => ({ ...route, pattern: `${route.pattern}/${tab}`, tab })),
];

const projects = { section: "Projects" } as const;
const platform = { section: "Platform" } as const;
const component = "/projects/:project/components/:name";

export const routes: Route[] = [
  { pattern: "/", page: Home, section: "Home" },
  { pattern: "/paths", page: Paths, section: "Paths" },
  { pattern: "/paths/:path", page: Path, section: "Paths", onAPath: true },
  { pattern: "/changes/:id", page: Change, section: "Activity" },
  { pattern: "/projects", page: Projects, ...projects },
  { pattern: "/projects/:project/settings", page: Settings, ...projects },
  ...tabbed(
    { pattern: "/projects/:project", page: Project, ...projects },
    "components",
    "cost",
    "changes",
  ),
  ...tabbed(
    { pattern: component, page: OneComponent, ...projects },
    "versions",
    "connections",
    "changes",
  ),
  { pattern: "/projects/:project/resources/:name", page: Resource, ...projects },
  { pattern: "/projects/:project/endpoints/:address", page: Endpoint, ...projects },
  { pattern: "/activity", page: Activity, section: "Activity" },
  { pattern: "/you", page: You },
  ...tabbed({ pattern: "/platform", page: Platform, ...platform }, "types", "rules", "access"),
  { pattern: "/platform/places/:id", page: Place, ...platform },
  { pattern: "/platform/people/:name", page: Person, ...platform },
];

export interface Found extends Route {
  params: Params;
}

export function routeFor(path: string): Found | undefined {
  for (const route of routes) {
    const params = match(route.pattern, path);
    if (params) return { ...route, params };
  }
  return undefined;
}
