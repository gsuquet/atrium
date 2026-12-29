import type { Run } from "./follow.ts";
import { versionOf } from "./path-common.ts";
import type { Held, Version } from "./ports.ts";

export interface Unsettled {
  run: string;
  state: "moving" | "failed";
}

export type Next = Version & { state: Unsettled["state"]; noReport?: true };

export interface OnLive {
  runs?: Version;
  next?: Next;
  neverRan: ReadonlySet<string>;
}

const isMerged = (run: Run) =>
  run.state === "stopped" ? run.stopped.by === "delivery" : run.state !== "saved";

const stateOf = (run: Run): Unsettled["state"] => (run.state === "stopped" ? "failed" : "moving");

const decides = ["project", "component", "resource", "endpoint", "reach", "retire", "bring"];

export function unsettled(runs: readonly Run[], thing: string): Unsettled | undefined {
  const last = runs.find(
    (run) => isMerged(run) && decides.includes(run.path) && run.things.includes(thing),
  );
  return !last || last.state === "done" || last.overtaken
    ? undefined
    : { run: last.id, state: stateOf(last) };
}

const isLost = (run: Run) => run.state === "stopped" && !run.stopped.stillRuns;

function idOnLive(events: readonly Run[], held: string): string | undefined {
  let version: string | undefined = held;
  let comesBack = false;
  for (const [index, run] of events.entries()) {
    const works =
      run.state === "done" || (index > 0 && run.state === "running" && run.noReport === true);
    if (run.path === "retire") {
      if (!comesBack) return version;
      if (works || isLost(run)) return undefined;
      comesBack = false;
    } else if (comesBack) {
      return undefined;
    } else if (works) {
      return run.moves?.from === version ? run.moves?.to : version;
    } else if (run.path === "component" || isLost(run)) {
      return undefined;
    } else if (run.path === "bring") {
      comesBack = true;
    } else {
      version = run.moves?.from;
    }
  }
  return comesBack ? undefined : version;
}

const starts = ["component", "retire", "bring"];
const moves = ["live", "back"];

function neverRanIn(events: readonly Run[], { older }: Held): ReadonlySet<string> {
  const tried = events.flatMap(({ moves: move, state }) => (move ? [{ ...move, state }] : []));
  const ran = tried.flatMap(({ from, to, state }, index) => {
    const cameLive = tried.slice(index + 1).find((earlier) => earlier.to === from);
    return [...(cameLive?.state === "stopped" ? [] : [from]), ...(state === "stopped" ? [] : [to])];
  });
  const failed = tried.map(({ to }) => to).filter((id) => !ran.includes(id));
  return new Set(older.map(({ id }) => id).filter((id) => failed.includes(id)));
}

export function onLive(
  runs: readonly Run[],
  component: string,
  together: readonly string[],
  versions: Held,
): OnLive {
  const { live, older } = versions;
  const events = runs.filter(
    (run) =>
      isMerged(run) &&
      ((starts.includes(run.path) && run.things.includes(versionOf(component))) ||
        (moves.includes(run.path) &&
          together.some((name) => run.things.includes(versionOf(name))))),
  );
  const neverRan = neverRanIn(events, versions);
  const [last] = events;
  if (!live) return { neverRan };
  if (!last || (last.moves && last.moves.to !== live.id)) return { runs: live, neverRan };
  const id = idOnLive(events, live.id);
  if (id === live.id) return { runs: live, neverRan };
  const known = older.find((version) => version.id === id);
  return {
    ...(id === undefined ? {} : { runs: known ?? { id, name: id, note: "" } }),
    next: {
      ...live,
      state: stateOf(last),
      ...(last.state === "running" && last.noReport ? { noReport: true } : {}),
    },
    neverRan,
  };
}
