import type { Run } from "@atrium/core";
import { For } from "solid-js";
import { ChangeRows } from "../components/ChangeRows.tsx";
import { Column, Section } from "../shell/Page.tsx";
import { byDay } from "../words.ts";

export function Changes(props: { name: string; changes: readonly Run[] }) {
  return (
    <Column>
      <For
        each={byDay(props.changes)}
        keyed={({ title }) => title}
        fallback={<p>Atrium knows no change of {props.name} yet.</p>}
      >
        {(day) => (
          <Section title={day().title}>
            <ChangeRows changes={day().runs} underItsDay />
          </Section>
        )}
      </For>
    </Column>
  );
}
