import { type Element, Show } from "solid-js";
import { TextButton } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import type { Action } from "./Press.tsx";
import "./AgentNote.css";

export function AgentNote(props: { title?: string; action?: Action; children: Element }) {
  return (
    <div class="agent-note">
      <p class="who">
        <Icon name="message-circle" size={18} />
        An agent adds
      </p>
      <Show when={props.title}>
        <strong>{props.title}</strong>
      </Show>
      <p>{props.children}</p>
      <Show when={props.action}>
        {(action) => <TextButton {...action()}>{action().label}</TextButton>}
      </Show>
    </div>
  );
}
