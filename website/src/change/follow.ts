import type { Run } from "@atrium/core";
import { createEffect, createMemo, createSignal } from "solid-js";
import { api, NotThere } from "../api.ts";
import { useAtrium } from "../atrium.ts";
import { isMoving } from "../states.ts";

const every = 1500;

export const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

const endOf = (run: Run) => {
  if (run.state === "done") return `Done. ${sentence(run.done.title)}`;
  return run.state === "stopped" ? `Stopped. ${sentence(run.stopped.why)}` : "";
};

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
  const run = createMemo(() => newer() ?? first());

  createEffect(run, {
    effect(now, before) {
      if (before && now && isMoving(before) && !isMoving(now)) {
        setEnd(endOf(now));
        again();
      }
      if (!now || !isMoving(now)) return undefined;
      let isOver = false;
      let isAsking = false;
      const look = async () => {
        if (document.visibilityState !== "visible" || isAsking) return;
        isAsking = true;
        const found = await api.change(now.id).catch(() => ({ ...now }));
        if (!isOver) setNewer(found);
      };
      const timer = setTimeout(look, every);
      document.addEventListener("visibilitychange", look);
      return () => {
        isOver = true;
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", look);
      };
    },
    error: () => undefined,
  });

  return { run, end };
}
