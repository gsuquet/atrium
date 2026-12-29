import type { Run, Undo } from "@atrium/core";
import { Show } from "solid-js";
import { Actions, Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { Facts } from "../components/Facts.tsx";
import { type Stopped, statusOfRun } from "../states.ts";
import { sentence } from "../words.ts";
import { WayBack, WaysOn } from "./StoppedChange.tsx";

type Done = Extract<Run, { state: "done" }>;

const replaces = ({ path, undo }: Stopped) =>
  path === "back" || (path === "live" && undo !== undefined && "path" in undo);

function NoWayBack(props: { undo?: Undo }) {
  const never = () => (props.undo && "never" in props.undo ? props.undo.never : undefined);
  return <Show when={never()}>{(why) => <p class="no-way-back">{why()}</p>}</Show>;
}

export function DoneCard(props: { run: Done; project?: string }) {
  return (
    <div class="ended">
      <Card title={props.run.done.title} status={statusOfRun(props.run)} result />
      <Show when={props.run.done.rows.length > 0}>
        <Facts facts={props.run.done.rows} />
      </Show>
      <Actions>
        <Show when={props.project}>
          {(href) => <Button href={href()}>Open {props.run.project}</Button>}
        </Show>
        <WayBack undo={props.run.undo} kind="quiet" />
      </Actions>
      <NoWayBack undo={props.run.undo} />
    </div>
  );
}

export function StoppedCard(props: { run: Stopped; project?: string }) {
  const stopped = () => props.run.stopped;
  const isMerged = () => stopped().by === "delivery";
  const facts = () => [
    ...(replaces(props.run)
      ? [
          {
            name: "What ran before",
            value: stopped().stillRuns ? "Still runs" : "Does not run any more",
          },
        ]
      : []),
    { name: "Last error", value: `“${stopped().why}”` },
  ];
  return (
    <div class="ended">
      <Card
        title={isMerged() ? "It did not work" : stopped().why}
        status={statusOfRun(props.run)}
        actions={
          <>
            <WaysOn run={props.run} />
            <Show when={props.project}>
              {(href) => (
                <Button kind="quiet" href={href()}>
                  Open {props.run.project}
                </Button>
              )}
            </Show>
          </>
        }
      >
        {sentence(stopped().stays)}
      </Card>
      <Show when={isMerged()}>
        <Facts facts={facts()} />
      </Show>
      <NoWayBack undo={props.run.undo} />
    </div>
  );
}
