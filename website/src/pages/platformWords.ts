import { keepsData, type Me, type PlaceSeen, type PlatformSeen } from "@atrium/core";
import { count, euros } from "../words.ts";

export const whereItIs = ({ home }: PlaceSeen) => (home ? "In your home" : "Outside your home");

export const retiredIn = (seen: PlatformSeen, { id }: PlaceSeen) =>
  seen.resources.filter(({ runs, retired }) => retired && runs.id === id).length;

export const whatRunsIn = ({ components, resources }: PlaceSeen, retired: number) => {
  const runs = components + resources > 0;
  const kept =
    retired > 0 ? `, ${runs ? "and" : "but"} it keeps ${count(retired, "retired resource")}` : "";
  return runs
    ? `Runs ${count(components, "component")} and ${count(resources, "resource")}${kept}`
    : `Nothing runs here${kept}`;
};

export const offerInWords = ({
  type,
  cost,
  largest,
  speaks,
  backups,
}: PlaceSeen["offers"][number]) =>
  [
    `${euros(cost)} a month`,
    ...(largest === undefined ? [] : [`up to ${largest} GB each`]),
    ...(speaks === undefined ? [] : [speaks]),
    ...(keepsData(type) ? [backups ? "with backups" : "no backup"] : []),
  ].join(", ");

export const limitsInWords = (limits: Me["limits"]) =>
  limits ? `${count(limits.projects, "project")}, ${euros(limits.cost)} a month` : "No limit";
