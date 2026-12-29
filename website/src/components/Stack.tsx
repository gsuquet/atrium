import { For, Show } from "solid-js";
import { TextButton } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { type Action, Press, type PressTarget } from "./Press.tsx";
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
  layers: readonly { title: string; detail: string; status: Status; actions?: readonly Action[] }[];
}) {
  return (
    <ol class="version-stack">
      <For each={props.layers} keyed={false}>
        {(layer, index) => (
          <li class={["layer", tone(index)]}>
            <strong>{layer().title}</strong>
            <span class="detail">{layer().detail}</span>
            <StatusMark {...layer().status} />
            <Show when={layer().actions?.length}>
              <div class="layer-actions">
                <For each={layer().actions} keyed={false}>
                  {(action) => <TextButton {...action()}>{action().label}</TextButton>}
                </For>
              </div>
            </Show>
          </li>
        )}
      </For>
    </ol>
  );
}
