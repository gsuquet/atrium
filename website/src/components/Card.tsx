import { type Element, Show } from "solid-js";
import { Actions } from "./Button.tsx";
import { type Status, StatusMark } from "./StatusMark.tsx";
import "./Card.css";

export function Card(props: {
  title: string;
  status: Status;
  result?: boolean;
  actions?: Element;
  children?: Element;
}) {
  return (
    <section class={["card", { result: props.result }]}>
      <StatusMark {...props.status} />
      <h2>{props.title}</h2>
      <Show when={props.children}>
        <p>{props.children}</p>
      </Show>
      <Show when={props.actions}>
        <Actions>{props.actions}</Actions>
      </Show>
    </section>
  );
}
