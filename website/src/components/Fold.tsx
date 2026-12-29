import { type Element, Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import "./Fold.css";

export function Fold(props: { title: string; detail?: string; children: Element }) {
  return (
    <details class="fold">
      <summary>
        <span>
          <h2>{props.title}</h2>
          <Show when={props.detail}>
            <small>{props.detail}</small>
          </Show>
        </span>
        <Icon name="chevron-down" />
      </summary>
      <div class="inside">{props.children}</div>
    </details>
  );
}
