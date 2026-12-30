import type { Answers, Obstacle, PathId, Preparation, Run } from "@atrium/core";
import { api, isStopped } from "../api.ts";
import type { Atrium } from "../atrium.ts";
import { confirmWith } from "../passkey.ts";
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

export interface Lost {
  path: PathId;
  summary: string;
  before?: ReadonlySet<string>;
}

const mostConfirmations = 3;

const notConfirmed: Obstacle = {
  title: "You did not confirm it",
  text: "Nothing changed. Press again, and use your passkey.",
};

const keptMoving: Obstacle = {
  title: "Git changed each time you confirmed",
  text: "Nothing of yours was saved. Press again in a moment.",
};

const isUndoneSince = (found: Run, later: readonly Run[]) =>
  later.some(({ things }) => things.some((thing) => found.things.includes(thing)));

export function createPress({ changes, me, lostPresses }: Atrium) {
  const lostLike = ({ path, summary }: Sent) =>
    lostPresses.find((lost) => lost.path === path && lost.summary === summary);

  const forget = (lost: Lost | undefined) => {
    if (lost) lostPresses.splice(lostPresses.indexOf(lost), 1);
  };

  const madeByNow = (): Pick<Lost, "before"> => {
    try {
      return { before: new Set(changes().map(({ id }) => id)) };
    } catch {
      return {};
    }
  };

  async function savedAfterAll({ path, summary, before }: Lost): Promise<string | undefined> {
    if (!before) return undefined;
    const runs = await api.changes();
    const index = runs.findIndex(
      (run) =>
        run.by === me().name && run.path === path && run.summary === summary && !before.has(run.id),
    );
    const found = runs[index];
    return found && !isUndoneSince(found, runs.slice(0, index)) ? found.id : undefined;
  }

  async function send(sent: Sent): Promise<Outcome> {
    const { path, answers, seen, toType, typed, summary } = sent;
    const before = lostLike(sent);
    const pressed: Lost = before ?? { path, summary, ...madeByNow() };
    const isSaved = (run: string): Outcome => {
      forget(before);
      return { kind: "saved", run };
    };
    const isLost = (): Outcome => {
      if (!before) lostPresses.push(pressed);
      return { kind: "lost" };
    };
    try {
      const run = before && (await savedAfterAll(before));
      if (run) return isSaved(run);
      const pressing = { answers, seen, ...(toType ? { typed } : {}) };
      let answer = await api.press(path, pressing);
      for (let asked = 0; answer.outcome === "confirm" && asked < mostConfirmations; asked += 1) {
        const proof = await confirmWith(answer.ask).catch(() => undefined);
        if (proof === undefined) return { kind: "refused", obstacle: notConfirmed };
        answer = await api.press(path, { ...pressing, proof });
      }
      switch (answer.outcome) {
        case "saved":
          return isSaved(answer.run);
        case "confirm":
          return { kind: "refused", obstacle: keptMoving };
        case "unsure":
          return isLost();
        case "refused": {
          const isWrong = toType !== undefined && typed.trim() !== toType;
          return { kind: isWrong ? "wrong-name" : "refused", obstacle: answer.obstacle };
        }
        case "look-again": {
          const wasLost = lostPresses.some((lost) => lost.path === path);
          return {
            kind: wasLost ? "changed-after-lost" : "changed",
            preparation: answer.preparation,
          };
        }
      }
    } catch (error) {
      return isStopped(error) ? { kind: "refused", obstacle: error.obstacle } : isLost();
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
