import { type Element, Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { Press, type PressTarget } from "./Press.tsx";
import "./Button.css";

export function Button(
  props: PressTarget & {
    kind?: "main" | "quiet" | "danger";
    small?: boolean;
    off?: boolean;
    children: Element;
  },
) {
  const kind = () => props.kind ?? "main";
  return (
    <Press {...props} class={["button", kind(), { small: props.small }]}>
      {props.children}
      <Show when={kind() !== "quiet"}>
        <Icon name="arrow-right" size={18} />
      </Show>
    </Press>
  );
}

export function TextButton(
  props: PressTarget & { icon?: IconName; expanded?: boolean; children: Element },
) {
  return (
    <Press {...props} class="text-button">
      <Show when={props.icon}>{(icon) => <Icon name={icon()} size={18} />}</Show>
      {props.children}
    </Press>
  );
}

export function Actions(props: { children: Element }) {
  return <div class="actions">{props.children}</div>;
}
