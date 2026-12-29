import type { Run, Undo } from "@atrium/core";
import { Show } from "solid-js";
import { Actions, Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { Facts } from "../components/Facts.tsx";
import { checkHref } from "../path/check.ts";
import { statusOfRun } from "../states.ts";
import { sentence } from "./follow.ts";

type Done = Extract<Run, { state: "done" }>;
type Halted = Extract<Run, { state: "stopped" }>;

function WayBack(props: { undo?: Undo; kind: "main" | "quiet" }) {
  const way = () => (props.undo && "path" in props.undo ? props.undo : undefined);
  return (
    <Show when={way()}>
      {(found) => (
        <Button kind={props.kind} href={checkHref(found())}>
          {found().text}
        </Button>
      )}
    </Show>
  );
}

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

export function StoppedCard(props: { run: Halted; project?: string }) {
  const stopped = () => props.run.stopped;
  const isMerged = () => stopped().by === "delivery";
  const facts = () => [
    {
      name: "What ran before",
      value: stopped().stillRuns ? "Still runs" : "Does not run any more",
    },
    { name: "Last error", value: `“${stopped().why}”` },
  ];
  return (
    <div class="ended">
      <Card
        title={isMerged() ? "It did not work" : stopped().why}
        status={statusOfRun(props.run)}
        actions={
          <>
            <WayBack undo={props.run.undo} kind="main" />
            <Show when={props.run.again}>
              {(way) => <Button href={checkHref(way())}>{way().text}</Button>}
            </Show>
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
