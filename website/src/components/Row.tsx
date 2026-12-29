import { children, type Element, For, Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { Press, type PressTarget } from "./Press.tsx";
import { type Status, StatusMark } from "./StatusMark.tsx";
import { ToolLogo } from "./ToolLogo.tsx";
import "./Row.css";

export type RowContent = PressTarget & {
  title: string;
  detail: string;
  status?: Status;
  end?: string;
} & ({ icon: IconName; tool?: undefined } | { tool: string; icon?: undefined });

export function Row(props: RowContent) {
  return (
    <Press {...props} class="row">
      <span class="what">
        <Show when={props.icon} fallback={<ToolLogo tool={props.tool ?? ""} />}>
          {(icon) => <Icon name={icon()} size={22} />}
        </Show>
        <span>
          <strong>{props.title}</strong>
          <small>{props.detail}</small>
        </span>
      </span>
      <span class="end">
        <Show when={props.status}>{(status) => <StatusMark {...status()} />}</Show>
        <Show when={props.end}>
          <small>{props.end}</small>
        </Show>
        <Icon name="arrow-right" size={18} />
      </span>
    </Press>
  );
}

export function Rows(props: { children: Element }) {
  const rows = children(() => props.children);
  return (
    <ul class="rows">
      <For each={rows.toArray().filter(Boolean)}>{(row) => <li>{row}</li>}</For>
    </ul>
  );
}
