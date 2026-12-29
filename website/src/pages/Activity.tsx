import type { Run } from "@atrium/core";
import { createMemo, For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Actions, Button } from "../components/Button.tsx";
import { Fold } from "../components/Fold.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { Switch } from "../components/Switch.tsx";
import { address, answersIn, go, hrefs } from "../router.ts";
import { Column, Columns, Page, Section } from "../shell/Page.tsx";
import {
  iconOfPath,
  iconOfType,
  isMoving,
  statusOfPreview,
  statusOfRun,
  type Waiting,
  waitingIn,
} from "../states.ts";
import { by, daysAgo, hour, when } from "../words.ts";

const everything = "All";
const kept = 100;
const spans = ["Now", "Today", "Yesterday", "Last 7 days", "Earlier"] as const;

function spanOf(run: Run): (typeof spans)[number] {
  if (isMoving(run)) return "Now";
  const days = daysAgo(run.at);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return days <= 7 ? "Last 7 days" : "Earlier";
}

const spansOf = (runs: readonly Run[]) =>
  spans
    .map((name) => ({ name, runs: runs.filter((run) => spanOf(run) === name) }))
    .filter((span) => span.runs.length > 0);

const moment = (at: string) => (daysAgo(at) > 0 ? when(at) : hour(at));

function Runs(props: { runs: readonly Run[] }) {
  const { me } = useAtrium();
  return (
    <Rows>
      <For each={props.runs} keyed={({ id }) => id}>
        {(run) => (
          <Row
            title={run().summary}
            detail={`By ${by(run().by, me().name)}, ${moment(run().at)}`}
            icon={iconOfPath(run().path)}
            status={run().state === "done" ? undefined : statusOfRun(run())}
            href={hrefs.change(run().id)}
          />
        )}
      </For>
    </Rows>
  );
}

function WaitingRows(props: { waiting: readonly Waiting[] }) {
  return (
    <Rows>
      <For
        each={props.waiting}
        keyed={({ component, preview }) => `${component.name} ${preview.id}`}
      >
        {(waiting) => (
          <Row
            title={waiting().preview.name}
            detail={`${waiting().component.name} in ${waiting().project}`}
            icon={iconOfType(waiting().component.type)}
            status={statusOfPreview(waiting().preview)}
            href={hrefs.component(waiting().project, waiting().component.name, "versions")}
          />
        )}
      </For>
    </Rows>
  );
}

function Timeline(props: { runs: readonly Run[] }) {
  return (
    <For
      each={spansOf(props.runs)}
      keyed={({ name }) => name}
      fallback={<p>Nothing was started with Atrium yet.</p>}
    >
      {(span) => (
        <Show
          when={span().name === "Earlier"}
          fallback={
            <Section title={span().name}>
              <Runs runs={span().runs} />
            </Section>
          }
        >
          <Fold title={`Earlier, ${span().runs.length}`}>
            <Runs runs={span().runs} />
          </Fold>
        </Show>
      )}
    </For>
  );
}

export function Activity() {
  const { projects, changes } = useAtrium();
  const chosen = createMemo(() => {
    const { project } = answersIn(address().search);
    return typeof project === "string" && project !== "" ? project : undefined;
  });
  const isShown = ({ project }: { project: string }) =>
    chosen() === undefined || project === chosen();
  const allWaiting = createMemo(() => waitingIn(projects().projects));
  const waiting = () => allWaiting().filter(isShown);
  const runs = () => changes().filter(isShown);
  const choices = () => [
    everything,
    ...[
      ...new Set(
        [...allWaiting(), ...changes(), ...(chosen() ? [{ project: chosen() }] : [])].map(
          ({ project }) => project ?? "",
        ),
      ),
    ].sort(),
  ];
  const someUnread = () =>
    projects().projects.some(
      ({ name, components }) =>
        isShown({ project: name }) && components.some(({ versions }) => versions === "unknown"),
    );
  const choose = (project: string) =>
    go(hrefs.activity(project === everything ? undefined : project), { replace: true, stay: true });

  return (
    <Page title="Activity" lead="What happens now, and everything that happened before.">
      <Show when={choices().length > 2 || chosen()}>
        <div>
          <Switch
            label="Show"
            choices={choices()}
            chosen={chosen() ?? everything}
            onChoose={choose}
          />
        </div>
      </Show>
      <Show
        when={waiting().length > 0 || runs().length > 0 || someUnread()}
        fallback={
          <>
            <p>
              Nothing happened{chosen() ? ` in ${chosen()}` : ""} yet. Each change that you start is
              listed here.
            </p>
            <Actions>
              <Button href="/paths">Choose a path</Button>
            </Actions>
          </>
        }
      >
        <Columns>
          <Section title={waiting().length > 0 ? `Waiting, ${waiting().length}` : "Waiting"}>
            <Show when={someUnread()}>
              <p>Atrium cannot read every version now. Look again in a moment.</p>
            </Show>
            <Show
              when={waiting().length > 0}
              fallback={
                <Show when={!someUnread()}>
                  <p>Nothing is waiting.</p>
                </Show>
              }
            >
              <WaitingRows waiting={waiting()} />
            </Show>
          </Section>
          <Column>
            <Timeline runs={runs()} />
            <Show when={changes().length >= kept}>
              <p>These are the last {kept} changes. The older ones are in Git.</p>
            </Show>
          </Column>
        </Columns>
      </Show>
    </Page>
  );
}
