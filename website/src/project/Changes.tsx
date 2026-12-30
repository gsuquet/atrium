import type { ProjectSeen } from "@atrium/core";
import { createMemo, For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { ChangeRows } from "../components/ChangeRows.tsx";
import { RowList } from "../components/Row.tsx";
import { Column, Columns, Section } from "../shell/Page.tsx";
import { cannotRead, isMoving, isUnread, rowOfWaiting, waitingIn } from "../states.ts";
import { byDay } from "../words.ts";
import "./Changes.css";

export function Changes(props: { project: ProjectSeen }) {
  const { changes } = useAtrium();
  const about = createMemo(() => changes().filter(({ project }) => project === props.project.name));
  const moving = () => about().filter(isMoving);
  const waiting = createMemo(() =>
    waitingIn([props.project]).map((one) => rowOfWaiting(one, props.project.name)),
  );
  const unread = () => isUnread([props.project]);
  const before = () => byDay(about().filter((run) => !isMoving(run)));
  return (
    <Columns>
      <Show when={waiting().length + moving().length > 0 || unread()}>
        <Column>
          <Show when={waiting().length > 0 || unread()}>
            <Section title="Waiting">
              <Show when={unread()}>
                <p>{cannotRead}</p>
              </Show>
              <Show when={waiting().length > 0}>
                <RowList rows={waiting()} />
              </Show>
            </Section>
          </Show>
          <Show when={moving().length > 0}>
            <Section title="Now">
              <ChangeRows changes={moving()} />
            </Section>
          </Show>
        </Column>
      </Show>
      <Column>
        <Section title="Before">
          <Show
            when={before().length > 0}
            fallback={
              <p>{moving().length > 0 ? "Nothing else changed yet." : "Nothing changed yet."}</p>
            }
          >
            <For each={before()} keyed={({ title }) => title}>
              {(one) => (
                <div class="day">
                  <h3>{one().title}</h3>
                  <ChangeRows changes={one().runs} underItsDay />
                </div>
              )}
            </For>
          </Show>
        </Section>
      </Column>
    </Columns>
  );
}
