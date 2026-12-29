import type { ProjectSeen } from "@atrium/core";
import { createMemo, For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Button, TextButton } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { WaitingChanges } from "../components/WaitingChanges.tsx";
import { hrefs } from "../router.ts";
import { Column, Columns, Section } from "../shell/Page.tsx";
import { statusOfRun } from "../states.ts";
import { list } from "../words.ts";
import { openAddresses } from "./addresses.ts";
import { Empty, isEmpty } from "./Empty.tsx";
import { Faults } from "./Faults.tsx";
import { RetiredCard } from "./Retired.tsx";
import { faultsOf, stoppedIn } from "./state.ts";
import { cannotRead, isUnread, waitingDetail, waitingRows, waitingWords } from "./waiting.ts";
import { aMonth, holds, isKept, partsOf, runsAt } from "./words.ts";
import "./Overview.css";

function Addresses(props: { project: ProjectSeen }) {
  return (
    <Show when={openAddresses(props.project).length > 0}>
      <ul class="addresses" aria-label="Addresses">
        <For each={openAddresses(props.project)} keyed={({ address }) => address}>
          {(endpoint) => (
            <li>
              <TextButton
                icon="globe"
                href={hrefs.endpoint(props.project.name, endpoint().address)}
              >
                {endpoint().address}
              </TextButton>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}

type Stopped = ReturnType<typeof stoppedIn>[number];

function wayOutOf({ notice, run }: Stopped) {
  if (run.undo && "path" in run.undo) return run.undo;
  return notice.way;
}

function StoppedChanges(props: { stopped: readonly Stopped[] }) {
  return (
    <For each={props.stopped} keyed={({ run }) => run.id}>
      {(one) => (
        <Card
          title={one().notice.title}
          status={statusOfRun(one().run)}
          actions={
            <>
              <Show when={wayOutOf(one())}>
                {(way) => <Button href={hrefs.path(way())}>{way().text}</Button>}
              </Show>
              <Button kind="quiet" href={hrefs.change(one().run.id)}>
                Look at it
              </Button>
            </>
          }
        >
          {one().notice.text}
        </Card>
      )}
    </For>
  );
}

const places = (project: ProjectSeen) => {
  if (project.retired) return "Nothing of it runs";
  const found = new Set(
    partsOf(project)
      .filter(isKept)
      .map(({ runs }) => runsAt(runs)),
  );
  return found.size > 0 ? `Runs ${list([...found])}` : `It would run ${runsAt(project.runs)}`;
};

function costliest(project: ProjectSeen) {
  if (project.cost === 0) return "Nothing of it costs anything";
  const [first] = partsOf(project)
    .filter(isKept)
    .toSorted((one, other) => other.cost - one.cost);
  return first ? `Most goes to ${first.name}` : "";
}

function Waiting(props: { project: ProjectSeen }) {
  const rows = createMemo(() => waitingRows(props.project));
  return (
    <Section title="Waiting">
      <Show when={rows().length > 0 || !isUnread(props.project)} fallback={<p>{cannotRead}</p>}>
        <WaitingChanges
          changes={rows()}
          total={rows().length}
          allHref={hrefs.project(props.project.name, "changes")}
        />
      </Show>
    </Section>
  );
}

export function Overview(props: { project: ProjectSeen }) {
  const atrium = useAtrium();
  const name = () => props.project.name;
  return (
    <div class="overview">
      <Addresses project={props.project} />
      <Columns>
        <Column>
          <RetiredCard project={props.project} />
          <Faults faults={faultsOf(atrium, name())} />
          <StoppedChanges stopped={stoppedIn(atrium, name())} />
          <Show when={!isEmpty(props.project)} fallback={<Empty project={props.project} />}>
            <Rows>
              <Row
                icon="package"
                title={holds(props.project)}
                detail={places(props.project)}
                href={hrefs.project(name(), "components")}
              />
              <Row
                icon="wallet"
                title={aMonth(props.project.cost)}
                detail={costliest(props.project)}
                href={hrefs.project(name(), "cost")}
              />
              <Row
                icon="git-pull-request"
                title={waitingWords(props.project)}
                detail={waitingDetail(props.project)}
                href={hrefs.project(name(), "changes")}
              />
            </Rows>
          </Show>
        </Column>
        <Show when={!props.project.retired && !isEmpty(props.project)}>
          <div class="only-wide">
            <Waiting project={props.project} />
          </div>
        </Show>
      </Columns>
    </div>
  );
}
