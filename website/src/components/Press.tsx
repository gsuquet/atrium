import type { JSX } from "@solidjs/web";
import { type Element, Show } from "solid-js";

export type PressTarget =
  { href: string; onPress?: undefined } | { href?: undefined; onPress: () => void };

export type Action = { label: string } & PressTarget;

export function Press(
  props: PressTarget & {
    class: JSX.ClassValue;
    off?: boolean;
    expanded?: boolean;
    children: Element;
  },
) {
  return (
    <Show
      when={props.href}
      fallback={
        <button
          type="button"
          class={props.class}
          disabled={props.off}
          aria-expanded={props.expanded === undefined ? undefined : `${props.expanded}`}
          onClick={() => props.onPress?.()}
        >
          {props.children}
        </button>
      }
    >
      {(href) => (
        <a class={props.class} href={href()}>
          {props.children}
        </a>
      )}
    </Show>
  );
}
