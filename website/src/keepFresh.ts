import { createEffect, createSignal } from "solid-js";

const shortest = 1500;
const longest = 30_000;
const slower = (pause: number) => Math.min(pause * 1.5, longest);

export function keepFresh(read: () => Promise<unknown>, moving: () => readonly unknown[]) {
  const [pace, setPace] = createSignal({ first: longest });
  createEffect(moving, {
    effect: ({ length }) => void setPace({ first: length > 0 ? shortest : longest }),
    error: () => void setPace({ first: longest }),
  });
  createEffect(pace, ({ first }) => {
    let pause = first;
    let timer: ReturnType<typeof setTimeout>;
    let isOver = false;
    const later = () => {
      clearTimeout(timer);
      if (!isOver && document.visibilityState === "visible") timer = setTimeout(look, pause);
    };
    const look = async () => {
      clearTimeout(timer);
      await read();
      pause = slower(pause);
      later();
    };
    const turn = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      pause = first;
      look();
    };
    later();
    document.addEventListener("visibilitychange", turn);
    return () => {
      isOver = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", turn);
    };
  });
}
