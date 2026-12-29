import type { ProjectSeen, Run } from "@atrium/core";
import type { Atrium } from "../atrium.ts";
import type { Status } from "../components/StatusMark.tsx";
import {
  changeStopped,
  changesOf,
  changing,
  currentOf,
  isMoving,
  isStopped,
  mistake,
  retired,
  type Stopped,
} from "../states.ts";
import { partsOf } from "../things.ts";
import { count } from "../words.ts";

export const rights = { own: "own it", change: "may change it", look: "may look" };

const owning = ({ owner, may }: ProjectSeen) =>
  may === "own" ? "You own it" : `${owner} owns it, and you ${rights[may]}`;

export const faultsOf = ({ projects }: Atrium, project: string) =>
  projects().faults.filter((fault) => fault.project === project);

const changesIn = ({ changes }: Atrium, project: string) =>
  changes().filter((run) => run.project === project);

const namesIn = (project: ProjectSeen) => [
  ...partsOf(project).map(({ name }) => name),
  ...project.endpoints.map(({ address }) => address),
];

export function stoppedIn(atrium: Atrium, project: ProjectSeen): Stopped[] {
  const all = changesIn(atrium, project.name);
  const me = atrium.me().name;
  const isStill = (run: Run) =>
    [...namesIn(project), ...run.things].some((name) => currentOf(changesOf(all, name)) === run);
  return all
    .filter(isStopped)
    .filter((run) => (run.by === me || run.stopped.by === "delivery") && isStill(run));
}

export function stateOf(atrium: Atrium, project: ProjectSeen): { status?: Status; detail: string } {
  if (project.retired) return { status: retired, detail: owning(project) };
  if (project.partlyRead) {
    const faults = faultsOf(atrium, project.name).length;
    const detail =
      faults > 0
        ? `${count(faults, "file has", "files have")} a mistake`
        : "Not everything of it could be read";
    return { status: mistake, detail };
  }
  const [stopped] = stoppedIn(atrium, project);
  if (stopped) return { status: changeStopped, detail: `Not done: ${stopped.summary}` };
  const moving = changesIn(atrium, project.name).find(isMoving);
  return moving ? { status: changing, detail: moving.summary } : { detail: owning(project) };
}
