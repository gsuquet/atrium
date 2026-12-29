import type { Run, Version, VersionsSeen } from "@atrium/core";
import type { Status } from "../components/StatusMark.tsx";
import { isStopped } from "../states.ts";

export const live: Status = { state: "works", word: "Live" };
const goingLive: Status = { state: "running", word: "Going live" };
const notLive: Status = { state: "failed", word: "Did not go live" };

interface LiveNow {
  runs?: Version | undefined;
  next?: Version;
  status: Status;
  earlier: Version[];
}

const isMerged = (run: Run) =>
  isStopped(run) ? run.stopped.by === "delivery" : run.state !== "saved";

const moves = (run: Run, component: string) =>
  (run.path === "live" || run.path === "back") && run.things.includes(`live:${component}`);

export function liveNow(
  changes: readonly Run[],
  component: string,
  { live: newest, older }: VersionsSeen,
): LiveNow {
  const last = changes.find((run) => moves(run, component) && isMerged(run));
  if (!newest || !last || last.state === "done") {
    return { runs: newest, status: live, earlier: older };
  }
  const status = isStopped(last) ? notLive : goingLive;
  if (isStopped(last) && !last.stopped.stillRuns) return { next: newest, status, earlier: older };
  const [runs, ...earlier] = older;
  return { runs, next: newest, status, earlier };
}
