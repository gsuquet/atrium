import { createSignal, For, Show } from "solid-js";
import { Button, TextButton } from "./Button.tsx";
import type { IconName } from "./icons.ts";
import type { Action } from "./Press.tsx";
import { type Status, StatusMark } from "./StatusMark.tsx";
import "./notice.css";
import "./Notification.css";

export function Notification(props: {
  title: string;
  detail: string;
  status: Status;
  aboutThePlatform?: boolean;
  action: Action;
  more: readonly (Action & { icon: IconName })[];
}) {
  const [open, setOpen] = createSignal(false);
  return (
    <article class="notice">
      <header>
        <StatusMark {...props.status} />
        <Show when={props.aboutThePlatform}>
          <span class="about">Platform</span>
        </Show>
      </header>
      <h3>{props.title}</h3>
      <p>{props.detail}</p>
      <div class="notice-actions">
        <Button {...props.action} kind="quiet" small>
          {props.action.label}
        </Button>
        <Show when={props.more.length > 0}>
          <TextButton expanded={open()} onPress={() => setOpen(!open())}>
            More
          </TextButton>
        </Show>
      </div>
      <Show when={open()}>
        <div class="notice-actions">
          <For each={props.more} keyed={false}>
            {(action) => <TextButton {...action()}>{action().label}</TextButton>}
          </For>
        </div>
      </Show>
    </article>
  );
}
