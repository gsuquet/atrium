import type { Run } from "@atrium/core";
import { createEffect, onSettled } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Result } from "../components/Message.tsx";
import { hrefs, onArrival } from "../router.ts";
import { isMoving } from "../states.ts";
import type { Message } from "./messages.ts";

const shownFor = 10_000;

const titleOf = (run: Run) => (run.state === "done" ? run.done.title : `Not done: ${run.summary}`);

const messageOf = (run: Run): Message => ({
  text: titleOf(run),
  label: "See it",
  href: hrefs.change(run.id),
});

const isOpen = ({ id }: Run) => location.pathname === hrefs.change(id);

export function Results() {
  const { me, changes, kept, message, tell, closeMessage, closeOpened } = useAtrium();
  let box!: HTMLDivElement;
  const moving = new Set<string>();

  const isNews = (run: Run) =>
    moving.has(run.id) && !isMoving(run) && !run.overtaken && !isOpen(run);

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
        if (news.length > 0) tell(...news.map(messageOf));
      },
      error: () => undefined,
    },
  );

  createEffect(message, (shown) => {
    if (!shown || shown.stays) return undefined;
    const timer = setInterval(() => {
      if (!box.matches(":hover, :focus-within")) closeMessage();
    }, shownFor);
    return () => clearInterval(timer);
  });

  onSettled(() => onArrival(closeOpened));

  return (
    <div ref={box}>
      <Result
        text={message()?.text}
        action={{ label: message()?.label ?? "", href: message()?.href ?? "" }}
        onClose={closeMessage}
      />
    </div>
  );
}
