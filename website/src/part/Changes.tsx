import type { Run } from "@atrium/core";
import { For } from "solid-js";
import { Column, Section } from "../shell/Page.tsx";
import { daysAgo, hour, when } from "../words.ts";
import { ChangeRows } from "./ChangeRows.tsx";

function dayOf(at: string) {
  const days = daysAgo(at);
  if (days <= 0) return "Today";
  return days === 1 ? "Yesterday" : when(at);
}

const byDay = (changes: readonly Run[]) => [
  ...Map.groupBy(changes, ({ at }) => dayOf(at))
    .entries()
    .map(([day, runs]) => ({ day, runs })),
];

export function Changes(props: { name: string; changes: readonly Run[] }) {
  return (
    <Column>
      <For
        each={byDay(props.changes)}
        keyed={({ day }) => day}
        fallback={<p>Atrium knows no change of {props.name} yet.</p>}
      >
        {(one) => (
          <Section title={one().day}>
            <ChangeRows changes={one().runs} at={(at) => `at ${hour(at)}`} />
          </Section>
        )}
      </For>
    </Column>
  );
}
