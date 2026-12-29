import type { Run } from "@atrium/core";
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  useContext,
} from "solid-js";
import { api, Blocked, NotThere } from "./api.ts";
import { createKept } from "./kept.ts";
import { onArrival } from "./router.ts";
import { isMoving } from "./states.ts";

const followEvery = 1500;

export function createAtrium() {
  const kept = createKept();
  const [lostAt, setLostAt] = createSignal<string>();
  let readAt = "";

  function known<T>(ask: () => Promise<T>) {
    const [newer, setNewer] = createSignal<{ found: T } | { error: unknown }>();
    let asked = 0;
    let last = "";
    const first = createMemo(async () => {
      const found = await ask();
      readAt = new Date().toISOString();
      last = JSON.stringify(found);
      return found;
    });
    const read = createMemo(() => {
      const now = newer();
      if (!now) return first();
      if ("error" in now) throw now.error;
      return now.found;
    });
    const again = async () => {
      asked += 1;
      const number = asked;
      try {
        const found = await ask();
        if (number !== asked) return;
        readAt = new Date().toISOString();
        setLostAt(undefined);
        const text = JSON.stringify(found);
        if (text !== last) setNewer({ found });
        last = text;
      } catch (error) {
        if (number !== asked) return;
        if (error instanceof Blocked || error instanceof NotThere) {
          last = "";
          setNewer({ error });
        } else setLostAt(readAt);
      }
    };
    return [read, again] as const;
  }

  const [me, meAgain] = known(api.me);
  const [projects, projectsAgain] = known(api.projects);
  const [paths, pathsAgain] = known(api.paths);
  const [changes, changesAgain] = known(api.changes);
  const [notices, noticesAgain] = known(() => api.notices(kept.muted()));

  createEffect(kept.muted, () => void noticesAgain(), { defer: true });

  const again = () =>
    Promise.all([meAgain(), projectsAgain(), pathsAgain(), changesAgain(), noticesAgain()]);

  createEffect(() => changes().some(isMoving), {
    effect(moving) {
      if (!moving) return undefined;
      let timer: ReturnType<typeof setTimeout>;
      let isOver = false;
      const later = () => {
        timer = setTimeout(async () => {
          await again();
          if (!isOver) later();
        }, followEvery);
      };
      later();
      return () => {
        isOver = true;
        clearTimeout(timer);
      };
    },
    error: () => undefined,
  });

  onSettled(() => {
    const comeBack = () => {
      if (document.visibilityState === "visible") again();
    };
    const stop = onArrival(again);
    document.addEventListener("visibilitychange", comeBack);
    addEventListener("online", again);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", comeBack);
      removeEventListener("online", again);
    };
  });

  return { me, projects, paths, changes, notices, again, lostAt, kept };
}

export type Atrium = ReturnType<typeof createAtrium>;

export const AtriumContext = createContext<Atrium>();

export const useAtrium = (): Atrium => useContext(AtriumContext);

export const isAbout = (run: Run, project: string, ...things: string[]) =>
  run.project === project &&
  (things.length === 0 || things.some((thing) => run.things.includes(thing)));
