import type { Me, PlaceSeen } from "@atrium/core";
import type { IconName } from "../components/icons.ts";
import { count, euros } from "../words.ts";

export const iconOfPlace = ({ home }: PlaceSeen): IconName => (home ? "house" : "cloud");

export const whereItIs = ({ home }: PlaceSeen) => (home ? "In your home" : "Outside your home");

export const whatRunsIn = ({ components, resources }: PlaceSeen) =>
  components + resources === 0
    ? "Nothing runs here"
    : `Runs ${count(components, "component")} and ${count(resources, "resource")}`;

export const limitsInWords = (limits: Me["limits"]) =>
  limits ? `${count(limits.projects, "project")}, ${euros(limits.cost)} a month` : "No limit";

export const whatTheyDo = ({ runsPlatform }: { runsPlatform: boolean }) =>
  runsPlatform ? "Runs the platform" : "Uses the platform";
