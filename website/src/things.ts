import type { ComponentSeen, ProjectSeen, ResourceSeen } from "@atrium/core";
import { aMonth, count, euros, list } from "./words.ts";

export type Part = ComponentSeen | ResourceSeen;

export const isKept = ({ retired }: { retired?: unknown }) => retired === undefined;

export const isComponent = (part: Part): part is ComponentSeen => "uses" in part;

export const partsOf = ({ components, resources }: ProjectSeen): Part[] => [
  ...components,
  ...resources,
];

export function holds({ components, resources, partlyRead }: ProjectSeen): string {
  const counts = [
    { amount: components.filter(isKept).length, one: "component" },
    { amount: resources.filter(isKept).length, one: "resource" },
  ].filter(({ amount }) => amount > 0);
  if (counts.length > 0) return list(counts.map(({ amount, one }) => count(amount, one)));
  return partlyRead ? "Its files cannot be read" : "Nothing is in it yet";
}

export const costs = ({ cost, partlyRead }: ProjectSeen) =>
  partlyRead ? `At least ${euros(cost)} a month` : aMonth(cost);

export const mayAdd = (project: ProjectSeen) => project.may !== "look" && isKept(project);
