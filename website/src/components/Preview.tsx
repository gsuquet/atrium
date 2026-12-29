import { Show } from "solid-js";
import { linkTo } from "../outside.ts";
import { Button, TextButton } from "./Button.tsx";
import type { Action } from "./Press.tsx";
import { type Status, StatusMark } from "./StatusMark.tsx";
import "./notice.css";

export function Preview(props: {
  branch: string;
  detail: string;
  address?: string;
  status: Status;
  action?: Action;
  change?: { number: number; href: string };
}) {
  return (
    <article class="notice">
      <header>
        <StatusMark {...props.status} />
      </header>
      <h3>{props.branch}</h3>
      <p>{props.detail}</p>
      <Show when={props.address}>
        <p>{props.address}</p>
      </Show>
      <Show when={props.action || props.address || props.change}>
        <div class="notice-actions">
          <Show when={props.action}>
            {(action) => (
              <Button {...action()} kind="quiet" small>
                {action().label}
              </Button>
            )}
          </Show>
          <Show when={props.address && linkTo(props.address)}>
            {(href) => <TextButton href={href()}>Open it</TextButton>}
          </Show>
          <Show when={props.change}>
            {(change) => <TextButton href={change().href}>Change {change().number}</TextButton>}
          </Show>
        </div>
      </Show>
    </article>
  );
}
