import { For, Show } from "solid-js";
import { Icon } from "../components/Icon.tsx";
import type { IconName } from "../components/icons.ts";
import { type Status, StatusMark } from "../components/StatusMark.tsx";
import "./Parts.css";

export interface Part {
  name: string;
  href: string;
  icon: IconName;
  detail: string;
  status?: Status;
  facts: readonly { name: string; value: string }[];
}

export function Parts(props: { parts: readonly Part[] }) {
  return (
    <ul class="parts">
      <For each={props.parts} keyed={(part) => part.href}>
        {(part) => (
          <li>
            <span class="tile">
              <Icon name={part().icon} />
            </span>
            <div class="head">
              <div class="name">
                <h3>
                  <a href={part().href}>{part().name}</a>
                </h3>
                <small>{part().detail}</small>
              </div>
              <Show when={part().status}>{(status) => <StatusMark {...status()} />}</Show>
            </div>
            <Show when={part().facts.length > 0}>
              <dl>
                <For each={part().facts} keyed={(fact) => fact.name}>
                  {(fact) => (
                    <div>
                      <dt>{fact().name}</dt>
                      <dd>{fact().value}</dd>
                    </div>
                  )}
                </For>
              </dl>
            </Show>
          </li>
        )}
      </For>
    </ul>
  );
}
