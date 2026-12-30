import { createEffect, type Element, onSettled, Show } from "solid-js";
import { TextButton } from "../components/Button.tsx";
import { Icon } from "../components/Icon.tsx";
import type { IconName } from "../components/icons.ts";
import { type Status, StatusMark } from "../components/StatusMark.tsx";
import { mayTakeTheFocus } from "../router.ts";
import "./Page.css";

export function Page(props: {
  title: string;
  tabTitle?: string;
  back?: { label: string; href: string };
  end?: Element;
  icon?: IconName;
  status?: Status;
  lead?: Element;
  children?: Element;
}) {
  let heading!: HTMLHeadingElement;
  createEffect(
    () => props.tabTitle ?? props.title,
    (title) => {
      document.title = title === "Atrium" ? title : `${title}, Atrium`;
    },
  );
  onSettled(() => {
    if (mayTakeTheFocus()) heading.focus({ preventScroll: true });
  });
  return (
    <div class="page">
      <Show when={props.back !== undefined || props.end !== undefined}>
        <div class="above">
          <Show when={props.back} fallback={<span />}>
            {(back) => (
              <TextButton icon="arrow-left" href={back().href}>
                Back to {back().label}
              </TextButton>
            )}
          </Show>
          {props.end}
        </div>
      </Show>
      <header class={["page-title", { "with-icon": props.icon !== undefined }]}>
        <Show when={props.icon}>
          {(icon) => (
            <span class={["tile", props.status?.state]}>
              <Icon name={icon()} size={24} />
            </span>
          )}
        </Show>
        <div class="title">
          <h1 tabindex="-1" ref={heading}>
            {props.title}
          </h1>
          <Show when={props.status}>{(status) => <StatusMark {...status()} />}</Show>
        </div>
        <Show when={props.lead}>
          <div class="lead">{props.lead}</div>
        </Show>
      </header>
      {props.children}
    </div>
  );
}

export function Columns(props: { children: Element }) {
  return <div class="columns">{props.children}</div>;
}

export function Column(props: { children: Element }) {
  return <div class="column">{props.children}</div>;
}

export function Section(props: {
  title: string;
  detail?: Element;
  end?: Element;
  children: Element;
}) {
  return (
    <section class="section">
      <header>
        <h2>{props.title}</h2>
        {props.end}
        <Show when={props.detail}>
          <small>{props.detail}</small>
        </Show>
      </header>
      {props.children}
    </section>
  );
}
