import type { JSX } from "@solidjs/web";
import { type Element, Show } from "solid-js";

export type PressTarget =
  | { href: string; onPress?: undefined; off?: undefined }
  | { href?: undefined; onPress: () => void; off?: boolean };

export type Action = { label: string } & PressTarget;

export function Press(
  props: PressTarget & {
    class: JSX.ClassValue;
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
          aria-disabled={props.off ? "true" : undefined}
          aria-expanded={props.expanded === undefined ? undefined : `${props.expanded}`}
          onClick={() => {
            if (!props.off) {
              props.onPress?.();
            }
          }}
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
