import { addDays, dayInWords } from "./days.ts";
import { latestRuns, type Run } from "./follow.ts";
import { type Following, look } from "./look.ts";
import type { Obstacle } from "./path.ts";
import { keptUntil } from "./path-retire.ts";
import type { Adapters } from "./ports.ts";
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
}

export interface Settings {
  muted: readonly string[];
  hour: number;
  daily: boolean;
}

const sentence = (text: string) => `${text.replace(/\.+$/, "")}.`;

const causeOf = ({ path, summary }: Run) => `${path}: ${summary}`;

export function noticeOf(run: Run): Notice | undefined {
  const about = { cause: causeOf(run), project: run.project, stopsLive: false };
  if (run.state === "done") {
    return { ...about, level: "your-results", title: run.done.title, text: "", button: "See it" };
  }
  if (run.state !== "stopped") return undefined;
  const { by, why, stays } = run.stopped;
  return {
    ...about,
    level: by === "check" ? "your-results" : "needs-you",
    title: `${run.summary}: it stopped`,
    text: `${sentence(why)} ${sentence(stays)}`,
    button: by === "git" ? "Try again" : "Look at it",
  };
}

const latest = (runs: readonly Run[]) =>
  runs.filter((run, index) => runs.findIndex((one) => causeOf(one) === causeOf(run)) === index);

const soon = 7;

const deletions = (world: World): Notice[] =>
  keptUntil(world)
    .filter(({ until }) => until < addDays(world.today, soon))
    .map(({ project, name, what, until }) => ({
      level: "later",
      cause: `retired ${what}`,
      project,
      title: `You can bring ${name} back until ${dayInWords(until)}`,
      text: "After that, nothing of it is kept.",
      button: "Bring it back",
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
  const mine = found.filter(({ by }) => by === world.who);
  return [...latest(mine).flatMap((run) => noticeOf(run) ?? []), ...deletions(world)];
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
