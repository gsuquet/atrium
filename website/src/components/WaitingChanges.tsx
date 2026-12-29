import { For, Show } from "solid-js";
import { TextButton } from "./Button.tsx";
import { Row, type RowContent, Rows } from "./Row.tsx";

const shown = 3;

export function WaitingChanges(props: { changes: readonly RowContent[]; allHref: string }) {
  return (
    <div>
      <Rows>
        <For each={props.changes.slice(0, shown)}>{(change) => <Row {...change} />}</For>
      </Rows>
      <Show when={props.changes.length > shown}>
        <TextButton href={props.allHref}>All {props.changes.length} changes</TextButton>
      </Show>
    </div>
  );
}
