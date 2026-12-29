import { keepsData, type Me, type PlaceSeen } from "@atrium/core";
import { count, euros } from "../words.ts";

export const whereItIs = ({ home }: PlaceSeen) => (home ? "In your home" : "Outside your home");

export const whatRunsIn = ({ components, resources }: PlaceSeen) =>
  components + resources === 0
    ? "Nothing runs here"
    : `Runs ${count(components, "component")} and ${count(resources, "resource")}`;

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
