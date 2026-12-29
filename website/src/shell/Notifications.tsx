import type { Notice } from "@atrium/core";
import { For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";

export const idOf = ({ cause, run, title }: Notice) => `${cause} ${run ?? ""} ${title}`;

export function Notifications(_props: { onClose: () => void }) {
  const { notices } = useAtrium();
  return (
    <Show when={notices().lines.length > 0} fallback={<p>Nothing needs you.</p>}>
      <ul>
        <For each={notices().lines}>{(line) => <li>{line.title}</li>}</For>
      </ul>
    </Show>
  );
}
