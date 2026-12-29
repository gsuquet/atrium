import type { Run, Step } from "@atrium/core";
import { Match, Show, Switch } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { DoneCard, StoppedCard } from "../change/Ended.tsx";
import { createFollowed } from "../change/follow.ts";
import { PathSteps } from "../components/PathSteps.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { Stages } from "../components/Stages.tsx";
import type { Status } from "../components/StatusMark.tsx";
import { hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Column, Columns, Page, Section } from "../shell/Page.tsx";
import { NothingHere } from "../shell/Problem.tsx";
import { iconOfPath, isMoving, statusOfRun } from "../states.ts";
import { by, when } from "../words.ts";
import "../change/Change.css";

const statuses: Record<Step["state"], Status> = {
  done: { state: "works", word: "Done" },
  now: { state: "running", word: "Now" },
  next: { state: "not-yet", word: "Not started yet" },
  failed: { state: "failed", word: "Stopped here" },
};

const stagesOf = ({ steps }: Run) =>
  steps.map(({ text, state }) => ({ title: text, status: statuses[state] }));

const hasNoReport = (run: Run) => run.state === "running" && run.noReport === true;

function Steps(props: { run: Run }) {
  return (
    <Section title="Step by step">
      <div class="change-steps">
        <Stages stages={stagesOf(props.run)} />
        <Show when={hasNoReport(props.run)}>
          <p>Nothing says yet how far it is.</p>
        </Show>
        <Show when={isMoving(props.run)}>
          <p>It goes on when you leave this page. You find it in Activity.</p>
        </Show>
      </div>
    </Section>
  );
}

function WhereNext(props: { run: Run }) {
  const { paths, projects } = useAtrium();
  const path = () => {
    const { run } = props;
    if (run.state !== "done" || run.path !== "project") return undefined;
    const isThere = projects().projects.some(
      ({ name, may, retired }) => name === run.project && may !== "look" && !retired,
    );
    return isThere
      ? paths().find(({ id, obstacle }) => id === "component" && !obstacle)
      : undefined;
  };
  return (
    <Show when={path()}>
      {(next) => (
        <Section title="Where next">
          <Rows>
            <Row
              icon={iconOfPath(next().id)}
              title={next().name}
              detail={next().gives}
              href={hrefs.path({ path: next().id, answers: { project: props.run.project } })}
            />
          </Rows>
        </Section>
      )}
    </Show>
  );
}

function Followed(props: { run: Run; end: string }) {
  const { me, projects } = useAtrium();
  const done = () => (props.run.state === "done" ? props.run : undefined);
  const stopped = () => (props.run.state === "stopped" ? props.run : undefined);
  const project = () =>
    projects().projects.some(({ name }) => name === props.run.project)
      ? hrefs.project(props.run.project)
      : undefined;
  return (
    <Page
      title={props.run.summary}
      back={{ label: "Activity", href: "/activity" }}
      status={isMoving(props.run) ? statusOfRun(props.run) : undefined}
      lead={`By ${by(props.run.by, me().name)}, ${when(props.run.at)}`}
    >
      <p class="unseen" role="status">
        {props.end}
      </p>
      <Columns>
        <Column>
          <PathSteps at={done() ? "done" : "follow"} />
          <Switch fallback={<Steps run={props.run} />}>
            <Match when={done()}>{(run) => <DoneCard run={run()} project={project()} />}</Match>
            <Match when={stopped()}>
              {(run) => <StoppedCard run={run()} project={project()} />}
            </Match>
          </Switch>
          <WhereNext run={props.run} />
        </Column>
        <Show when={!isMoving(props.run)}>
          <Column>
            <Steps run={props.run} />
          </Column>
        </Show>
      </Columns>
    </Page>
  );
}

export function Change(props: PageProps) {
  const { run, end } = createFollowed(() => props.params.id ?? "");
  return (
    <Show when={run()} fallback={<NothingHere what="This change" />}>
      {(found) => <Followed run={found()} end={end()} />}
    </Show>
  );
}
