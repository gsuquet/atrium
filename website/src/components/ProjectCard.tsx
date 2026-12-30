import { For, Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { type Status, StatusMark } from "./StatusMark.tsx";
import "./ProjectCard.css";

export function ProjectCard(props: {
  name: string;
  href: string;
  icon: IconName;
  detail: string;
  status?: Status;
  numbers: readonly {
    icon: IconName;
    value: string;
    detail: string;
    percentUsed?: number;
    nearLimit?: boolean;
  }[];
}) {
  return (
    <article class={["project-card", props.status?.state]}>
      <header>
        <span class="tile">
          <Icon name={props.icon} size={24} />
        </span>
        <div class="title">
          <h2>
            <a href={props.href}>{props.name}</a>
          </h2>
          <Show when={props.status}>{(status) => <StatusMark {...status()} />}</Show>
        </div>
        <p>{props.detail}</p>
      </header>
      <ul>
        <For each={props.numbers} keyed={false}>
          {(number) => (
            <li class={{ "near-limit": number().nearLimit }}>
              <Icon name={number().icon} />
              <strong>{number().value}</strong>
              <small>{number().detail}</small>
              <Show when={number().percentUsed !== undefined}>
                <div class="bar" aria-hidden="true">
                  <span style={{ width: `${Math.min(number().percentUsed ?? 0, 100)}%` }} />
                </div>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </article>
  );
}
