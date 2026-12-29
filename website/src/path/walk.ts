import type { Answers, Obstacle, Preparation } from "@atrium/core";
import { createEffect, createMemo, createSignal, flush, onCleanup } from "solid-js";
import { api } from "../api.ts";
import { useAtrium } from "../atrium.ts";
import { address, answersIn, go, hrefs } from "../router.ts";
import { checkMark } from "./check.ts";

export type News = { kind: "changed" | "lost" } | { kind: "refused"; obstacle: Obstacle };

export const shownIn = (preparation?: Preparation) =>
  preparation && "shown" in preparation ? preparation.shown : undefined;

function withoutUseless(preparation: Preparation, answers: Answers): Answers | undefined {
  const { state, questions } = preparation;
  if (state !== "blocked" || questions.length === 0 || shownIn(preparation)) return undefined;
  const needed = Object.entries(answers).filter(([key]) =>
    questions.some((question) => question.key === key),
  );
  return needed.length < Object.keys(answers).length ? Object.fromEntries(needed) : undefined;
}

export function createWalk(pathAt: () => string) {
  const { again } = useAtrium();
  const [preparation, setPreparation] = createSignal<Preparation>();
  const [problem, setProblem] = createSignal<unknown>();
  const [asked, setAsked] = createSignal(false);
  const [news, setNews] = createSignal<News>();
  const [pressing, setPressing] = createSignal(false);
  const path = createMemo(pathAt);
  const search = createMemo(() => address().search);
  const answers = createMemo(() => answersIn(search()));
  const mark = createMemo(() => (address() ? location.hash : ""));
  const isChecking = () => mark() === checkMark && shownIn(preparation()) !== undefined;

  let isGone = false;
  let reading = 0;
  let latest: Promise<Preparation | undefined>;

  const goTo = (to: Answers, how: { mark?: string; replace: boolean; stay?: boolean }) =>
    go(`${hrefs.path({ path: path(), answers: to })}${how.mark ?? ""}`, how);

  function show(found: Preparation) {
    setProblem(undefined);
    setPreparation(found);
    if (location.hash === checkMark && !shownIn(found)) {
      setAsked(true);
      goTo(answersIn(location.search), { replace: true, stay: true });
    }
    flush();
  }

  async function read(of: string, from: string): Promise<Preparation | undefined> {
    reading += 1;
    const number = reading;
    const given = answersIn(from);
    try {
      const found = await api.prepare(of, given);
      if (isGone) return undefined;
      if (number !== reading) return latest;
      const useful = withoutUseless(found, given);
      if (useful) {
        goTo(useful, { mark: location.hash, replace: true, stay: true });
        return latest;
      }
      show(found);
      return found;
    } catch (error) {
      if (isGone) return undefined;
      if (number !== reading) return latest;
      setProblem(error);
      return undefined;
    }
  }

  const readNow = () => {
    latest = read(path(), location.search);
    return latest;
  };

  createEffect(
    () => ({ of: path(), from: search() }),
    ({ of, from }) => {
      setNews(undefined);
      latest = read(of, from);
    },
  );
  onCleanup(() => {
    isGone = true;
  });

  return {
    preparation,
    problem,
    asked,
    news,
    pressing,
    answers,
    isChecking,
    answer(key: string, value: string | string[]) {
      goTo({ ...answers(), [key]: value }, { replace: true, stay: true });
    },
    async check(): Promise<boolean> {
      const found = await (problem() ? readNow() : latest);
      if (isGone) return true;
      if (shownIn(found)) {
        goTo(answers(), { mark: checkMark, replace: false });
        return true;
      }
      setAsked(true);
      flush();
      return false;
    },
    backToAnswers: () => goTo(answers(), { replace: true }),
    async press(seen: string, typed?: string) {
      if (pressing()) return;
      setPressing(true);
      setNews(undefined);
      flush();
      const sent = { answers: answers(), seen, ...(typed === undefined ? {} : { typed }) };
      try {
        const answer = await api.press(path(), sent);
        if (answer.outcome === "saved") {
          if (isGone) again();
          else go(hrefs.change(answer.run), { replace: true });
        } else if (!isGone && answer.outcome === "refused") {
          setNews({ kind: "refused", obstacle: answer.obstacle });
        } else if (!isGone && answer.outcome === "look-again") {
          setNews({ kind: "changed" });
          show(answer.preparation);
        }
      } catch {
        if (!isGone) setNews({ kind: "lost" });
      }
      if (!isGone) setPressing(false);
    },
  };
}

export type Walk = ReturnType<typeof createWalk>;
