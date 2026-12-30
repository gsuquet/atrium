import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  untrack,
  useContext,
} from "solid-js";
import { api, isStopped, NotThere } from "./api.ts";
import { keepFresh } from "./keepFresh.ts";
import { createKept } from "./kept.ts";
import type { Lost } from "./path/press.ts";
import { onArrival } from "./router.ts";
import { createMessages } from "./shell/messages.ts";
import { isMoving } from "./states.ts";

export function createAtrium() {
  const kept = createKept();

  function known<T>(ask: () => Promise<T>) {
    const [newer, setNewer] = createSignal<{ found: T } | { error: unknown }>();
    const [lostAt, setLostAt] = createSignal<string>();
    let readAt = "";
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
        if (isStopped(error) || error instanceof NotThere) {
          setLostAt(undefined);
          last = "";
          setNewer({ error });
        } else setLostAt(readAt);
      }
    };
    return [read, again, lostAt] as const;
  }

  const [me, meAgain, meLostAt] = known(api.me);
  const [projects, projectsAgain, projectsLostAt] = known(api.projects);
  const [paths, pathsAgain, pathsLostAt] = known(api.paths);
  const [changes, changesAgain, changesLostAt] = known(api.changes);
  const [notices, noticesAgain, noticesLostAt] = known(() => api.notices(untrack(kept.muted)));

  const lostAt = () =>
    [meLostAt(), projectsLostAt(), pathsLostAt(), changesLostAt(), noticesLostAt()]
      .filter((time) => time !== undefined && time !== "")
      .sort()[0];

  createEffect(() => me().name, {
    effect: (name) => kept.belongsTo(name),
    error: () => undefined,
  });
  createEffect(kept.muted, () => void noticesAgain(), { defer: true });

  const again = () =>
    Promise.all([meAgain(), projectsAgain(), pathsAgain(), changesAgain(), noticesAgain()]);

  keepFresh(again, () => changes().filter(isMoving));

  onSettled(() => {
    const stop = onArrival(again);
    addEventListener("online", again);
    return () => {
      stop();
      removeEventListener("online", again);
    };
  });

  const lostPresses: Lost[] = [];

  return {
    me,
    projects,
    paths,
    changes,
    notices,
    again,
    lostAt,
    lostPresses,
    kept,
    ...createMessages(),
  };
}

export type Atrium = ReturnType<typeof createAtrium>;

export const AtriumContext = createContext<Atrium>();

export const useAtrium = (): Atrium => useContext(AtriumContext);
