import { children, type Element, For, Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { Press, type PressTarget } from "./Press.tsx";
import { type Status, StatusMark } from "./StatusMark.tsx";
import { ToolLogo } from "./ToolLogo.tsx";
import "./Row.css";

type NoTarget = { href?: undefined; onPress?: undefined };

export type RowContent = (PressTarget | NoTarget) & {
  title: string;
  detail: string;
  status?: Status;
  end?: string;
} & ({ icon: IconName; tool?: undefined } | { tool: string; icon?: undefined });

function Content(props: RowContent & { leads: boolean }) {
  return (
    <>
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
        <Show when={props.leads}>
          <Icon name="arrow-right" size={18} />
        </Show>
      </span>
    </>
  );
}

const targetOf = ({ href, onPress }: RowContent): PressTarget | undefined => {
  if (href !== undefined) return { href };
  return onPress && { onPress };
};

export function Row(props: RowContent) {
  return (
    <Show
      when={targetOf(props)}
      fallback={
        <div class="row">
          <Content {...props} leads={false} />
        </div>
      }
    >
      {(target) => (
        <Press {...target()} class="row">
          <Content {...props} leads />
        </Press>
      )}
    </Show>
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

export function RowList(props: { rows: readonly RowContent[] }) {
  return (
    <Rows>
      <For each={props.rows} keyed={({ title, detail, href }) => `${href} ${title} ${detail}`}>
        {(row) => <Row {...row()} />}
      </For>
    </Rows>
  );
}
