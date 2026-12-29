import type { Run } from "@atrium/core";
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  refresh,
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

  const kindly =
    <T>(ask: () => Promise<T>) =>
    async (before: T | undefined): Promise<T> => {
      try {
        const found = await ask();
        readAt = new Date().toISOString();
        setLostAt(undefined);
        return found;
      } catch (error) {
        if (before === undefined || error instanceof Blocked || error instanceof NotThere) {
          throw error;
        }
        setLostAt(readAt);
        return before;
      }
    };

  const me = createMemo(kindly(api.me));
  const projects = createMemo(kindly(api.projects));
  const paths = createMemo(kindly(api.paths));
  const changes = createMemo(kindly(api.changes));
  const notices = createMemo<Awaited<ReturnType<typeof api.notices>>>((before) => {
    const muted = kept.muted();
    return kindly(() => api.notices(muted))(before);
  });

  const again = () => {
    for (const memo of [me, projects, paths, changes, notices]) refresh(memo);
  };

  createEffect(() => changes().some(isMoving), {
    effect(moving) {
      if (!moving) return undefined;
      const timer = setInterval(again, followEvery);
      return () => clearInterval(timer);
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
