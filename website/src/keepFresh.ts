import { createEffect, createSignal } from "solid-js";

const whileMoving = 1500;
const whileStill = 30_000;

export function keepFresh(read: () => Promise<unknown>, isMoving: () => boolean) {
  const [pause, setPause] = createSignal(whileStill);
  createEffect(isMoving, {
    effect: (moving) => void setPause(moving ? whileMoving : whileStill),
    error: () => void setPause(whileStill),
  });
  createEffect(pause, (time) => {
    let timer: ReturnType<typeof setTimeout>;
    let isOver = false;
    const later = () => {
      clearTimeout(timer);
      if (!isOver && document.visibilityState === "visible") timer = setTimeout(look, time);
    };
    const look = async () => {
      clearTimeout(timer);
      await read();
      later();
    };
    const turn = () => (document.visibilityState === "visible" ? look() : clearTimeout(timer));
    later();
    document.addEventListener("visibilitychange", turn);
    return () => {
      isOver = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", turn);
    };
  });
}
