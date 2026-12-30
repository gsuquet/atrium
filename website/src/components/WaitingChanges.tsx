import { Show } from "solid-js";
import { TextButton } from "./Button.tsx";
import { type RowContent, RowList } from "./Row.tsx";

const shown = 3;

export function WaitingChanges(props: { changes: readonly RowContent[]; allHref: string }) {
  return (
    <div>
      <Show when={props.changes.length > 0} fallback={<p>Nothing is waiting.</p>}>
        <RowList rows={props.changes.slice(0, shown)} />
      </Show>
      <Show when={props.changes.length > shown}>
        <TextButton href={props.allHref}>All {props.changes.length} changes</TextButton>
      </Show>
    </div>
  );
}
