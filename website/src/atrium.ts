import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  useContext,
} from "solid-js";
import { api, Blocked, NotThere } from "./api.ts";
import { keepFresh } from "./keepFresh.ts";
import { createKept } from "./kept.ts";
import { onArrival } from "./router.ts";
import { createMessages } from "./shell/messages.ts";
import { isMoving } from "./states.ts";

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
      if (asked === 0) last = JSON.stringify(found);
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

  keepFresh(again, () => changes().some(isMoving));

  onSettled(() => {
    const stop = onArrival(again);
    addEventListener("online", again);
    return () => {
      stop();
      removeEventListener("online", again);
    };
  });

  return { me, projects, paths, changes, notices, again, lostAt, kept, ...createMessages() };
}

export type Atrium = ReturnType<typeof createAtrium>;

export const AtriumContext = createContext<Atrium>();

export const useAtrium = (): Atrium => useContext(AtriumContext);
