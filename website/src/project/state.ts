import { called, calledFirst, groupIn, type ProjectSeen } from "@atrium/core";
import type { Atrium } from "../atrium.ts";
import type { Status } from "../components/StatusMark.tsx";
import {
  changeStopped,
  changing,
  isMoving,
  isStanding,
  mistake,
  retired,
  type Stopped,
} from "../states.ts";
import { isGone } from "../things.ts";
import { count } from "../words.ts";

export const rights = { own: "own it", change: "may change it", look: "may look" };

function owning({ owner, may }: ProjectSeen) {
  if (may !== "own") return `${calledFirst(owner)} owns it, and you ${rights[may]}`;
  return groupIn(owner) === undefined ? "You own it" : `You own it, through ${called(owner)}`;
}

export const faultsOf = ({ projects }: Atrium, project: string) =>
  projects().faults.filter((fault) => fault.project === project);

const changesIn = ({ changes }: Atrium, project: string) =>
  changes().filter((run) => run.project === project);

export function stoppedIn(atrium: Atrium, project: ProjectSeen): Stopped[] {
  const me = atrium.me().name;
  return changesIn(atrium, project.name)
    .filter(isStanding)
    .filter((run) => run.by === me || run.stopped.by === "delivery");
}

export function stateOf(atrium: Atrium, project: ProjectSeen): { status?: Status; detail: string } {
  if (isGone(project)) return { status: retired, detail: owning(project) };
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
