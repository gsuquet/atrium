import type { ComponentSeen, ProjectSeen, ResourceSeen } from "@atrium/core";
import type { MapBox, MapContent } from "../components/layOut.ts";
import type { Status } from "../components/StatusMark.tsx";
import { hrefs } from "../router.ts";
import { iconOfType } from "../states.ts";
import { isKept } from "../things.ts";
import { audienceWords, onPlace } from "../words.ts";
import { openAddresses } from "./addresses.ts";

export function mapOf(
  project: ProjectSeen,
  statusOf: (part: string) => Status | undefined,
): MapContent {
  const components = project.components.filter(isKept);
  const endpoints = openAddresses(project);
  const box = (part: ComponentSeen | ResourceSeen, href: string): MapBox => {
    const status = statusOf(part.name);
    return {
      id: part.name,
      name: part.name,
      detail: `${part.typeName}, ${onPlace(part.runs)}`,
      icon: iconOfType(part.type),
      href,
      ...(status ? { status } : {}),
    };
  };
  const boxes = (parts: ComponentSeen[]) =>
    parts.map((part) => box(part, hrefs.component(project.name, part.name)));
  const isReached = ({ name }: ComponentSeen) => endpoints.some(({ to }) => to === name);
  return {
    addresses: endpoints.map(({ address, openTo }) => ({
      id: address,
      name: address,
      detail: audienceWords(openTo, project.owner),
      icon: "globe",
      href: hrefs.endpoint(project.name, address),
    })),
    columns: [
      boxes(components.filter(isReached)),
      boxes(components.filter((component) => !isReached(component))),
      project.resources
        .filter(isKept)
        .map((resource) => box(resource, hrefs.resource(project.name, resource.name))),
    ],
    links: [
      ...endpoints.map(({ address, to }) => ({ from: address, to })),
      ...components.flatMap(({ name, uses }) => uses.map((to) => ({ from: name, to }))),
    ],
  };
}
