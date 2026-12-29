import { For } from "solid-js";
import { type Status, StatusShape } from "./StatusMark.tsx";
import "./Stages.css";

export function Stages(props: { stages: readonly { title: string; status: Status }[] }) {
  return (
    <ol class="stages">
      <For each={props.stages} keyed={false}>
        {(stage) => (
          <li>
            <StatusShape state={stage().status.state} />
            <strong>{stage().title}</strong>
            <small>{stage().status.word}</small>
          </li>
        )}
      </For>
    </ol>
  );
}
