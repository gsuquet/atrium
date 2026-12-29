import type { Answers, Preparation } from "@atrium/core";
import { createEffect, createMemo, createSignal, flush, onCleanup } from "solid-js";
import { api } from "../api.ts";
import { useAtrium } from "../atrium.ts";
import { address, answersIn, go, hrefs, isFromHere } from "../router.ts";
import { checkMark } from "./check.ts";
import { createPress, messageOf, type News } from "./press.ts";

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
  const atrium = useAtrium();
  const send = createPress(atrium);
  const [preparation, setPreparation] = createSignal<Preparation>();
  const [problem, setProblem] = createSignal<unknown>();
  const [asked, setAsked] = createSignal(false);
  const [news, setNews] = createSignal<News>();
  const [pressing, setPressing] = createSignal(false);
  const [checking, setChecking] = createSignal(false);
  const [changed, setChanged] = createSignal<ReadonlySet<string>>(new Set());
  const path = createMemo(pathAt);
  const search = createMemo(() => address().search);
  const answers = createMemo(() => answersIn(search()));
  const mark = createMemo(() => (address() && isFromHere() ? location.hash : ""));
  const isChecking = () =>
    mark() === checkMark && !problem() && shownIn(preparation()) !== undefined;

  let isGone = false;
  let reading = 0;
  let latest: Promise<Preparation | undefined>;

  const goTo = (to: Answers, how: { mark?: string; replace: boolean; stay?: boolean }) =>
    go(`${hrefs.path({ path: path(), answers: to })}${how.mark ?? ""}`, how);

  function show(found: Preparation) {
    setProblem(undefined);
    setPreparation(found);
    if (mark() === checkMark && !shownIn(found)) {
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
      const useful = changed().size > 0 ? withoutUseless(found, given) : undefined;
      if (useful) {
        goTo(useful, { mark: mark(), replace: true, stay: true });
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

  const useful = () => {
    const found = preparation();
    return found && withoutUseless(found, answers());
  };

  return {
    preparation,
    problem,
    readNow,
    asked,
    news,
    pressing,
    checking,
    answers,
    isChecking,
    useful,
    hasChanged: (key: string) => changed().has(key),
    answerAll: (to: Answers) => goTo(to, { replace: true, stay: true }),
    answer(key: string, value: string | string[]) {
      setChanged(new Set([...changed(), key]));
      goTo({ ...answers(), [key]: value }, { replace: true, stay: true });
    },
    async check(): Promise<"goes" | "wrong" | "no-answer"> {
      if (checking()) return "goes";
      setChecking(true);
      const found = await (problem() ? readNow() : latest);
      if (isGone) return "goes";
      setChecking(false);
      if (shownIn(found)) {
        goTo(answers(), { mark: checkMark, replace: false });
        return "goes";
      }
      if (found) setAsked(true);
      flush();
      return found ? "wrong" : "no-answer";
    },
    backToAnswers: () => goTo(answers(), { replace: true }),
    async press(typed: string): Promise<News | undefined> {
      const pressed = preparation();
      if (pressing() || pressed?.state !== "ready") return undefined;
      setPressing(true);
      setNews(undefined);
      flush();
      const from = search();
      const { path: of, seen, shown } = pressed;
      const { summary, toType } = shown;
      const sent = { path: of, answers: answers(), seen, summary, typed };
      const outcome = await send(toType === undefined ? sent : { ...sent, toType });
      if (outcome.kind === "saved") {
        if (isGone) atrium.again();
        else go(hrefs.change(outcome.run), { replace: true });
        return undefined;
      }
      if (isGone) {
        atrium.tell(messageOf(outcome, sent));
        return undefined;
      }
      setPressing(false);
      setNews(outcome);
      if ("preparation" in outcome && search() === from) show(outcome.preparation);
      flush();
      return outcome;
    },
  };
}

export type Walk = ReturnType<typeof createWalk>;
