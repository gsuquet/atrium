import type { ProjectSeen, Run } from "@atrium/core";
import { createMemo, For, Show } from "solid-js";
import { isAbout, useAtrium } from "../atrium.ts";
import { Row, Rows } from "../components/Row.tsx";
import { hrefs } from "../router.ts";
import { Column, Columns, Section } from "../shell/Page.tsx";
import { iconOfPath, isMoving, statusOfRun } from "../states.ts";
import { by, daysAgo, hour, when } from "../words.ts";
import { cannotRead, isUnread, waitingRows } from "./waiting.ts";
import "./Changes.css";

function Runs(props: { runs: readonly Run[] }) {
  const { me } = useAtrium();
  return (
    <Rows>
      <For each={props.runs} keyed={({ id }) => id}>
        {(run) => (
          <Row
            icon={iconOfPath(run().path)}
            title={run().summary}
            detail={`By ${by(run().by, me().name)}, at ${hour(run().at)}`}
            status={run().state === "done" ? undefined : statusOfRun(run())}
            href={hrefs.change(run().id)}
          />
        )}
      </For>
    </Rows>
  );
}

function dayOf(at: string) {
  const days = daysAgo(at);
  if (days <= 0) return "Today";
  return days === 1 ? "Yesterday" : when(at);
}

function byDay(runs: readonly Run[]) {
  const days = new Map<string, Run[]>();
  for (const run of runs) {
    const day = dayOf(run.at);
    days.set(day, [...(days.get(day) ?? []), run]);
  }
  return [...days].map(([day, found]) => ({ day, runs: found }));
}

function Waiting(props: { project: ProjectSeen }) {
  const rows = createMemo(() => waitingRows(props.project));
  return (
    <Show when={rows().length > 0 || isUnread(props.project)}>
      <Section title="Waiting">
        <Show when={isUnread(props.project)}>
          <p>{cannotRead}</p>
        </Show>
        <Show when={rows().length > 0}>
          <Rows>
            <For each={rows()} keyed={({ title, href }) => `${href} ${title}`}>
              {(row) => <Row {...row()} />}
            </For>
          </Rows>
        </Show>
      </Section>
    </Show>
  );
}

export function Changes(props: { project: ProjectSeen }) {
  const { changes } = useAtrium();
  const about = createMemo(() => changes().filter((run) => isAbout(run, props.project.name)));
  const moving = () => about().filter(isMoving);
  const before = () => byDay(about().filter((run) => !isMoving(run)));
  return (
    <Columns>
      <Show
        when={waitingRows(props.project).length + moving().length > 0 || isUnread(props.project)}
      >
        <Column>
          <Waiting project={props.project} />
          <Show when={moving().length > 0}>
            <Section title="Now">
              <Runs runs={moving()} />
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
            <For each={before()} keyed={({ day }) => day}>
              {(one) => (
                <div class="day">
                  <h3>{one().day}</h3>
                  <Runs runs={one().runs} />
                </div>
              )}
            </For>
          </Show>
        </Section>
      </Column>
    </Columns>
  );
}
