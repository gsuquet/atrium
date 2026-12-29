import { addDays, dayInWords } from "./days.ts";
import { latestRuns, type Run } from "./follow.ts";
import { type Following, look } from "./look.ts";
import type { Obstacle } from "./path.ts";
import { keptUntil } from "./path-retire.ts";
import type { Adapters, Way } from "./ports.ts";
import type { World } from "./world.ts";

const levels = ["needs-you", "your-results", "later"] as const;

export interface Notice {
  level: (typeof levels)[number];
  cause: string;
  project: string;
  title: string;
  text: string;
  button: string;
  stopsLive: boolean;
  run?: string;
  way?: Way;
}

export interface Settings {
  muted: readonly string[];
  hour: number;
  daily: boolean;
}

const sentence = (text: string) => `${text.replace(/\.+$/, "")}.`;

export function noticeOf(run: Run): Notice | undefined {
  const about = {
    cause: run.things.join(" "),
    project: run.project,
    stopsLive: false,
    run: run.id,
  };
  if (run.state === "done") {
    return { ...about, level: "your-results", title: run.done.title, text: "", button: "See it" };
  }
  if (run.state !== "stopped") return undefined;
  const { by, why, stays, stillRuns } = run.stopped;
  return {
    ...about,
    stopsLive: (run.path === "live" || run.path === "back") && !stillRuns,
    level: by === "check" ? "your-results" : "needs-you",
    title: `Not done: ${run.summary}`,
    text: `${sentence(why)} ${sentence(stays)}`,
    button: by === "git" ? "Try again" : "Look at it",
    ...(by === "git" && run.again ? { way: run.again } : {}),
  };
}

const reachedGit = (run: Run) => run.state !== "stopped" || run.stopped.by === "delivery";

const isAbout = (later: Run, run: Run) =>
  run.things.every((thing) => later.things.includes(thing)) ||
  (later.path === "retire" &&
    later.state === "done" &&
    later.things.includes(`project:${run.project}`));

function overtakes(later: Run, run: Run): boolean {
  if (!isAbout(later, run) || (reachedGit(run) && !reachedGit(later))) return false;
  if (later.by === run.by) return true;
  const solves = reachedGit(run) || later.summary === run.summary;
  return solves && run.state === "stopped" && later.state === "done";
}

function repeats(run: Run, before: readonly Run[]): boolean {
  const last = before.find((one) => reachedGit(one) && isAbout(one, run));
  return !reachedGit(run) && last?.by === run.by && last.summary === run.summary;
}

const current = (runs: readonly Run[]) =>
  runs.filter(
    (run, index) =>
      !runs.slice(0, index).some((later) => overtakes(later, run)) &&
      !repeats(run, runs.slice(index + 1)),
  );

const soon = 7;

const deletions = (world: World): Notice[] =>
  keptUntil(world)
    .filter(({ until }) => until < addDays(world.today, soon))
    .map(({ thing, project, name, until, back, first }) => ({
      level: "later",
      cause: `retired ${thing}`,
      project,
      title: `You can bring ${name} back until ${dayInWords(until)}`,
      text: `${first ? `Bring ${first} back first. ` : ""}After that day, nothing of it is kept.`,
      button: back.text,
      way: back,
      stopsLive: false,
    }));

export async function notices(
  adapters: Adapters,
  { last, ...following }: Following & { last: number },
): Promise<Notice[] | Obstacle> {
  const looked = await look(adapters, following);
  if ("obstacle" in looked) return looked.obstacle;
  const { world } = looked;
  const found = await latestRuns(adapters, world, last);
  if (!Array.isArray(found)) return found;
  const mine = current(found).filter(({ by }) => by === world.who);
  return [...mine.flatMap((run) => noticeOf(run) ?? []), ...deletions(world)];
}

export function bell(notices: readonly Notice[], muted: readonly string[]) {
  const causes = new Set<string>();
  const lines = levels
    .flatMap((level) => notices.filter((notice) => notice.level === level))
    .filter(({ level, project }) => level === "needs-you" || !muted.includes(project))
    .filter(({ cause }) => {
      const first = !causes.has(cause);
      causes.add(cause);
      return first;
    });
  return { lines, count: lines.filter(({ level }) => level === "needs-you").length };
}

export function phone(
  notice: Notice,
  { muted, hour, daily }: Settings,
  leftPage: boolean,
): "now" | "once a day" | "never" {
  if (muted.includes(notice.project)) return "never";
  if (notice.level === "later") return daily ? "once a day" : "never";
  const night = hour >= 22 || hour < 7;
  if (night && !notice.stopsLive) return "never";
  return notice.level === "needs-you" || leftPage ? "now" : "never";
}
