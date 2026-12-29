import { type Element, For, Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { Press, type PressTarget } from "./Press.tsx";
import { type Status, StatusMark } from "./StatusMark.tsx";
import "./layers.css";
import "./Stack.css";

const tones = ["sky", "azure", "cobalt", "navy"];

const tone = (layer: number) => tones[Math.min(layer, tones.length - 1)];

export function PathStack(props: {
  layers: readonly ({ title: string; icon: IconName } & PressTarget)[];
}) {
  return (
    <ul class="path-stack">
      <For each={props.layers} keyed={false}>
        {(layer, index) => (
          <li>
            <Press {...layer()} class={["layer", tone(index)]}>
              <Icon name={layer().icon} size={22} />
              <span>{layer().title}</span>
              <Icon name="arrow-right" size={18} />
            </Press>
          </li>
        )}
      </For>
    </ul>
  );
}

export function VersionStack(props: {
  layers: readonly { title: string; detail: string; status: Status; actions?: Element }[];
}) {
  return (
    <ol class="version-stack">
      <For each={props.layers} keyed={false}>
        {(layer, index) => (
          <li class={["layer", tone(index)]}>
            <strong>{layer().title}</strong>
            <span class="detail">{layer().detail}</span>
            <StatusMark {...layer().status} />
            <Show when={layer().actions}>
              {(actions) => <div class="layer-actions">{actions()}</div>}
            </Show>
          </li>
        )}
      </For>
    </ol>
  );
}
