import type { Run } from "./run.ts";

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

export function noticeOf(run: Run, who: string): Notice | undefined {
  if (run.by !== who) return undefined;
  const about = { cause: `run ${run.id}`, project: run.project, stopsLive: false };
  if (run.state === "done") {
    return { ...about, level: "your-results", title: run.done.title, text: "", button: "Open it" };
  }
  if (run.state !== "stopped") return undefined;
  const { by, why, stays } = run.stopped;
  const stopped = { ...about, title: `${run.summary}: it stopped`, text: `${why}. ${stays}.` };
  return by === "check"
    ? { ...stopped, level: "your-results", button: "Look at it" }
    : { ...stopped, level: "needs-you", button: "Try again" };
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
