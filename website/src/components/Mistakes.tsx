import { For, Show } from "solid-js";
import { TextButton } from "./Button.tsx";
import type { Action } from "./Press.tsx";
import "./Mistakes.css";

export interface Mistake {
  path: string;
  text: string;
  action?: Action;
}

export function Mistakes(props: { mistakes: readonly Mistake[] }) {
  return (
    <ul class="mistakes">
      <For each={props.mistakes} keyed={({ path }) => path}>
        {(mistake) => (
          <li>
            <strong>{mistake().path}</strong>
            <span>{mistake().text}</span>
            <Show when={mistake().action}>
              {(action) => <TextButton {...action()}>{action().label}</TextButton>}
            </Show>
          </li>
        )}
      </For>
    </ul>
  );
}
