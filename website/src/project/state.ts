import type { ProjectSeen } from "@atrium/core";
import { type Atrium, isAbout } from "../atrium.ts";
import type { Status } from "../components/StatusMark.tsx";
import { isMoving, retired } from "../states.ts";
import { count } from "../words.ts";
import { owning } from "./words.ts";

export const mistake: Status = { state: "failed", word: "Mistake" };
const changing: Status = { state: "running", word: "Changing" };
const changeStopped: Status = { state: "failed", word: "Change stopped" };

export const faultsOf = ({ projects }: Atrium, project: string) =>
  projects().faults.filter((fault) => fault.project === project);

export const stoppedIn = ({ notices, changes }: Atrium, project: string) =>
  notices()
    .lines.filter((line) => line.project === project)
    .flatMap((notice) => {
      const run = changes().find(({ id }) => id === notice.run);
      return run?.state === "stopped" ? [{ notice, run }] : [];
    });

export function stateOf(atrium: Atrium, project: ProjectSeen): { status?: Status; detail: string } {
  if (project.retired) return { status: retired, detail: owning(project) };
  const faults = faultsOf(atrium, project.name).length;
  if (faults > 0) {
    return { status: mistake, detail: `${count(faults, "file has", "files have")} a mistake` };
  }
  const [stopped] = stoppedIn(atrium, project.name);
  if (stopped) return { status: changeStopped, detail: stopped.notice.title };
  const moving = atrium.changes().find((run) => isMoving(run) && isAbout(run, project.name));
  return moving ? { status: changing, detail: moving.summary } : { detail: owning(project) };
}

export function statusOfPart(atrium: Atrium, project: string, name: string): Status | undefined {
  const things = [name, `live:${name}`];
  if (stoppedIn(atrium, project).some(({ run }) => isAbout(run, project, ...things))) {
    return changeStopped;
  }
  const moves = atrium.changes().some((run) => isMoving(run) && isAbout(run, project, ...things));
  return moves ? changing : undefined;
}
