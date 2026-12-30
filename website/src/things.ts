import type {
  ComponentSeen,
  EndpointSeen,
  ProjectSeen,
  ResourceSeen,
  Unsettled,
} from "@atrium/core";
import { aMonth, audienceWords, count, euros, list, onPlace } from "./words.ts";

export type Part = ComponentSeen | ResourceSeen;

export const isKept = ({ retired }: { retired?: unknown }) => retired === undefined;

export const isGone = ({ retired, unsettled }: { retired?: unknown; unsettled?: Unsettled }) =>
  retired !== undefined && unsettled === undefined;

export const isThere = (thing: { retired?: unknown; unsettled?: Unsettled }) => !isGone(thing);

const isCounted = ({ counts }: Part) => counts;

export const isClosed = ({ openTo, unsettled }: EndpointSeen) =>
  openTo === "nobody" && unsettled === undefined;

export function whoOpens({ openTo, unsettled }: EndpointSeen, owner: string): string {
  if (!unsettled) return `${audienceWords(openTo, owner)} can open it`;
  return unsettled.state === "moving"
    ? "Who can open it is changing"
    : "Its last change did not work";
}

export function openedBy({ openTo, unsettled }: EndpointSeen, owner: string): string {
  if (!unsettled) return audienceWords(openTo, owner);
  return unsettled.state === "moving" ? "Changing now" : "Not known now";
}

export const isComponent = (part: Part): part is ComponentSeen => "uses" in part;

export const detailOf = (part: Part) =>
  isComponent(part) ? `${part.typeName}, ${onPlace(part.runs)}` : part.typeName;

export const partsOf = ({ components, resources }: ProjectSeen): Part[] => [
  ...components,
  ...resources,
];

export const byCost = (project: ProjectSeen) =>
  partsOf(project)
    .filter(isCounted)
    .toSorted((one, other) => other.cost - one.cost);

export const stillKept = (resources: readonly ResourceSeen[]) =>
  resources.filter((resource) => isGone(resource) && isCounted(resource)).length;

export function holds({ components, resources, partlyRead }: ProjectSeen): string {
  const counts = [
    { amount: components.filter(isThere).length, one: "component" },
    { amount: resources.filter(isThere).length, one: "resource" },
    { amount: stillKept(resources), one: "retired resource" },
  ].filter(({ amount }) => amount > 0);
  if (counts.length > 0) return list(counts.map(({ amount, one }) => count(amount, one)));
  return partlyRead ? "Its files cannot be read" : "Nothing is in it yet";
}

export const costs = ({ cost, partlyRead }: ProjectSeen) =>
  partlyRead ? `At least ${euros(cost)} a month` : aMonth(cost);

export const mayAdd = (project: ProjectSeen) => project.may !== "look" && isKept(project);
