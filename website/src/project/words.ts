import type { ProjectSeen } from "@atrium/core";
import { count, euros, list } from "../words.ts";

type Runs = ProjectSeen["runs"];
type Part = ProjectSeen["components"][number] | ProjectSeen["resources"][number];

export const isKept = ({ retired }: { retired?: unknown }) => retired === undefined;

export const partsOf = ({ components, resources }: ProjectSeen): Part[] => [
  ...components,
  ...resources,
];

export const runsAt = ({ name, home }: Runs) =>
  home ? name.charAt(0).toLowerCase() + name.slice(1) : `on ${name}`;

export const aMonth = (cost: number) => `${cost > 0 ? "About " : ""}${euros(cost)} a month`;

export function holds({ components, resources }: ProjectSeen) {
  const counts = [
    { amount: components.filter(isKept).length, one: "component" },
    { amount: resources.filter(isKept).length, one: "resource" },
  ].filter(({ amount }) => amount > 0);
  return counts.length > 0
    ? list(counts.map(({ amount, one }) => count(amount, one)))
    : "Nothing is in it yet";
}

const rights = { change: "may change it", look: "may look" };

export const owning = ({ owner, may }: ProjectSeen) =>
  may === "own" ? "You own it" : `${owner} owns it, and you ${rights[may]}`;

export const mayAdd = ({ may, retired }: ProjectSeen) => may !== "look" && retired === undefined;
