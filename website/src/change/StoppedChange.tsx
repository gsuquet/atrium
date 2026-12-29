import type { Undo } from "@atrium/core";
import { Show } from "solid-js";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { checkHref } from "../path/check.ts";
import { hrefs } from "../router.ts";
import { type Stopped, statusOfRun } from "../states.ts";
import { sentence } from "../words.ts";

export function WayBack(props: { undo?: Undo; kind?: "main" | "quiet" }) {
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

export function WaysOn(props: { run: Stopped }) {
  return (
    <>
      <WayBack undo={props.run.undo} />
      <Show when={props.run.again}>
        {(way) => <Button href={checkHref(way())}>{way().text}</Button>}
      </Show>
    </>
  );
}

export function StoppedChange(props: { run: Stopped }) {
  return (
    <Card
      title={`Not done: ${props.run.summary}`}
      status={statusOfRun(props.run)}
      actions={
        <>
          <WaysOn run={props.run} />
          <Button kind="quiet" href={hrefs.change(props.run.id)}>
            Find out why
          </Button>
        </>
      }
    >
      {sentence(props.run.stopped.why)} {sentence(props.run.stopped.stays)}
    </Card>
  );
}
