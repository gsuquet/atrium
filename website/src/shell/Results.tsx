import type { Run } from "@atrium/core";
import { createEffect, createSignal, onSettled } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Result } from "../components/Message.tsx";
import { hrefs, onArrival } from "../router.ts";
import { isMoving } from "../states.ts";

const shownFor = 10_000;

const titleOf = (run: Run) => (run.state === "done" ? run.done.title : `Not done: ${run.summary}`);

const isOpen = ({ id }: Run) => location.pathname === hrefs.change(id);

export function Results() {
  const { me, changes, kept } = useAtrium();
  const [ended, setEnded] = createSignal<Run[]>([]);
  let message!: HTMLDivElement;
  const moving = new Set<string>();

  const isNews = (run: Run) => moving.has(run.id) && !isMoving(run) && !isOpen(run);

  createEffect(
    () => {
      const muted = kept.muted();
      return changes().filter(({ by, project }) => by === me().name && !muted.includes(project));
    },
    {
      effect(mine) {
        const news = mine.filter(isNews);
        moving.clear();
        for (const run of mine.filter(isMoving)) moving.add(run.id);
        if (news.length > 0) setEnded((before) => [...before, ...news]);
      },
      error: () => undefined,
    },
  );

  const close = () => setEnded(([, ...others]) => others);

  createEffect(
    () => ended()[0],
    (run) => {
      if (!run) return undefined;
      const timer = setInterval(() => {
        if (!message.matches(":hover, :focus-within")) close();
      }, shownFor);
      return () => clearInterval(timer);
    },
  );

  onSettled(() => onArrival(() => setEnded((before) => before.filter((run) => !isOpen(run)))));

  const text = () => {
    const [run] = ended();
    return run && titleOf(run);
  };

  return (
    <div ref={message}>
      <Result
        text={text()}
        action={{ label: "See it", href: hrefs.change(ended()[0]?.id ?? "") }}
        onClose={close}
      />
    </div>
  );
}
