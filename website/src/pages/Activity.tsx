import { lastChanges, type Run } from "@atrium/core";
import { createMemo, For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Actions, Button } from "../components/Button.tsx";
import { ChangeRows } from "../components/ChangeRows.tsx";
import { Fold } from "../components/Fold.tsx";
import { RowList } from "../components/Row.tsx";
import { Switch } from "../components/Switch.tsx";
import { address, answersIn, go, hrefs } from "../router.ts";
import { Column, Columns, Page, Section } from "../shell/Page.tsx";
import { cannotRead, isMoving, isUnread, rowOfWaiting, waitingIn } from "../states.ts";
import { daysAgo } from "../words.ts";

const everything = "All";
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
              <ChangeRows
                changes={span().runs}
                underItsDay={span().name === "Today" || span().name === "Yesterday"}
              />
            </Section>
          }
        >
          <Fold title={`Earlier, ${span().runs.length}`}>
            <ChangeRows changes={span().runs} />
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
    isUnread(projects().projects.filter(({ name }) => isShown({ project: name })));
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
              <Button href={hrefs.paths()}>Choose a path</Button>
            </Actions>
          </>
        }
      >
        <Columns>
          <Section title={waiting().length > 0 ? `Waiting, ${waiting().length}` : "Waiting"}>
            <Show when={someUnread()}>
              <p>{cannotRead}</p>
            </Show>
            <Show
              when={waiting().length > 0}
              fallback={
                <Show when={!someUnread()}>
                  <p>Nothing is waiting.</p>
                </Show>
              }
            >
              <RowList rows={waiting().map((one) => rowOfWaiting(one))} />
            </Show>
          </Section>
          <Column>
            <Timeline runs={runs()} />
            <Show when={changes().length >= lastChanges}>
              <p>These are the last {lastChanges} changes. The older ones are in Git.</p>
            </Show>
          </Column>
        </Columns>
      </Show>
    </Page>
  );
}
