import { createEffect, type Element, Show } from "solid-js";
import { TextButton } from "./Button.tsx";
import type { Action } from "./Press.tsx";
import { StatusMark, StatusShape } from "./StatusMark.tsx";
import "./Message.css";

export function Result(props: { text?: string; action: Action; onClose: () => void }) {
  let before: HTMLElement | undefined;
  const enter = (event: FocusEvent & { currentTarget: HTMLElement }) => {
    const { currentTarget, relatedTarget } = event;
    if (relatedTarget instanceof HTMLElement && !currentTarget.contains(relatedTarget)) {
      before = relatedTarget;
    }
  };
  createEffect(
    () => props.text,
    (text) => {
      if (text) {
        return;
      }
      if (document.activeElement === document.body) {
        before?.focus({ preventScroll: true });
      }
      before = undefined;
    },
  );
  return (
    <div class="result-message" role="status">
      <Show when={props.text}>
        <div class="inset" onFocusIn={enter}>
          <span>{props.text}</span>
          <div class="choices">
            <TextButton {...props.action}>{props.action.label}</TextButton>
            <TextButton onPress={props.onClose}>Close</TextButton>
          </div>
        </div>
      </Show>
    </div>
  );
}

export function Warning(props: { children: Element }) {
  return (
    <div class="warning">
      <StatusShape state="slow" />
      <p>
        <strong>Be careful.</strong> {props.children}
      </p>
    </div>
  );
}

export function Offline(props: { since: string }) {
  return (
    <div class="offline" role="status">
      <StatusMark state="slow" word="You are offline" />
      <p>This is how it was at {props.since}. You can prepare a change, and start it later.</p>
    </div>
  );
}

export function Skeleton() {
  return (
    <div class="skeleton" role="status">
      <span class="unseen">Loading</span>
      <div />
      <div />
      <div />
    </div>
  );
}
