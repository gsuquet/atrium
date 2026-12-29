import { Show } from "solid-js";
import { TextButton } from "./Button.tsx";
import { type RowContent, RowList } from "./Row.tsx";

const shown = 3;

export function WaitingChanges(props: {
  changes: readonly RowContent[];
  total: number;
  allHref: string;
}) {
  return (
    <div>
      <Show when={props.total > 0} fallback={<p>Nothing is waiting.</p>}>
        <RowList rows={props.changes.slice(0, shown)} />
      </Show>
      <Show when={props.total > shown}>
        <TextButton href={props.allHref}>All {props.total} changes</TextButton>
      </Show>
    </div>
  );
}
