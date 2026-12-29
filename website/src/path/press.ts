import type { Answers, Obstacle, PathId, Preparation, Run } from "@atrium/core";
import { api, Blocked } from "../api.ts";
import type { Atrium } from "../atrium.ts";
import { hrefs } from "../router.ts";
import type { Message } from "../shell/messages.ts";

export interface Sent {
  path: PathId;
  answers: Answers;
  seen: string;
  summary: string;
  toType?: string;
  typed: string;
}

export type News =
  | { kind: "lost" }
  | { kind: "changed" | "changed-after-lost"; preparation: Preparation }
  | { kind: "refused" | "wrong-name"; obstacle: Obstacle };

export type Outcome = News | { kind: "saved"; run: string };

interface Lost {
  summary: string;
  before?: ReadonlySet<string>;
}

export function createPress({ changes, me }: Atrium) {
  let lost: Lost | undefined;

  const madeByNow = (): ReadonlySet<string> | undefined => {
    try {
      return new Set(changes().map(({ id }) => id));
    } catch {
      return undefined;
    }
  };

  async function savedAfterAll({ path, summary }: Sent): Promise<string | undefined> {
    const before = lost?.before;
    if (!before || lost?.summary !== summary) return undefined;
    const isIt = (run: Run) =>
      run.by === me().name && run.path === path && run.summary === summary && !before.has(run.id);
    const runs = await api.changes().catch((): Run[] => []);
    return runs.find(isIt)?.id;
  }

  async function send(sent: Sent): Promise<Outcome> {
    const { path, answers, seen, toType, typed, summary } = sent;
    const before = lost ? lost.before : madeByNow();
    try {
      const answer = await api.press(path, { answers, seen, ...(toType ? { typed } : {}) });
      if (answer.outcome === "saved") return { kind: "saved", run: answer.run };
      if (answer.outcome === "refused") {
        const isWrong = toType !== undefined && typed.trim() !== toType;
        return { kind: isWrong ? "wrong-name" : "refused", obstacle: answer.obstacle };
      }
      const { preparation } = answer;
      if (!lost) return { kind: "changed", preparation };
      const run = await savedAfterAll(sent);
      return run ? { kind: "saved", run } : { kind: "changed-after-lost", preparation };
    } catch (error) {
      if (error instanceof Blocked) return { kind: "refused", obstacle: error.obstacle };
      lost = { summary, ...(before ? { before } : {}) };
      return { kind: "lost" };
    }
  }

  return send;
}

const wordsOf = (news: News, summary: string) => {
  switch (news.kind) {
    case "lost":
      return `Atrium does not answer. It may be saved already: ${summary}`;
    case "changed":
      return `Something changed, so nothing was saved: ${summary}`;
    case "changed-after-lost":
      return `Something changed. Your first press may have been saved: ${summary}`;
    default:
      return `Not done: ${summary}. ${news.obstacle.title}`;
  }
};

export const messageOf = (news: News, { path, answers, summary }: Sent): Message => ({
  text: wordsOf(news, summary),
  label: "Go back to it",
  href: hrefs.path({ path, answers }),
  stays: true,
});
