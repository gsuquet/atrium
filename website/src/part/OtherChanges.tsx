import type { Run } from "@atrium/core";
import { createMemo, Show } from "solid-js";
import { ChangeRows } from "../components/ChangeRows.tsx";
import { Section } from "../shell/Page.tsx";
import { currentOf } from "../states.ts";

export function OtherChanges(props: { changes: readonly Run[] }) {
  const others = createMemo(() => {
    const current = currentOf(props.changes)?.id;
    return props.changes.filter(({ id }) => id !== current);
  });
  return (
    <Show when={others().length > 0}>
      <Section title="Changes">
        <ChangeRows changes={others()} />
      </Section>
    </Show>
  );
}
