import type { Run } from "@atrium/core";
import { createEffect, createMemo, createSignal } from "solid-js";
import { api, NotThere } from "../api.ts";
import { useAtrium } from "../atrium.ts";
import { keepFresh } from "../keepFresh.ts";
import { isMoving } from "../states.ts";
import { sentence } from "../words.ts";

const endOf = (run: Run) => {
  if (run.state === "done") return `Done. ${sentence(run.done.title)}`;
  return run.state === "stopped" ? `Stopped. ${sentence(run.stopped.why)}` : "";
};

const isSame = (one?: Run, other?: Run) => JSON.stringify(one) === JSON.stringify(other);

export function createFollowed(id: () => string) {
  const { again } = useAtrium();
  const [end, setEnd] = createSignal("");
  const [newer, setNewer] = createSignal<Run>();

  const first = createMemo<Run | undefined>(async () => {
    const asked = id();
    try {
      return await api.change(asked);
    } catch (error) {
      if (error instanceof NotThere) return undefined;
      throw error;
    }
  });
  const run = createMemo(() => newer() ?? first(), { equals: isSame });

  createEffect(run, {
    effect(now, before) {
      if (before && now && isMoving(before) && !isMoving(now)) {
        setEnd(endOf(now));
        again();
      }
    },
    error: () => undefined,
  });

  let asked = 0;
  keepFresh(
    async () => {
      asked += 1;
      const number = asked;
      const found = await api.change(id()).catch(() => undefined);
      if (found && number === asked) setNewer(found);
    },
    () => [run()].filter((now) => now !== undefined && isMoving(now)),
  );

  return { run, end };
}
