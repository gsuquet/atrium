import { Show } from "solid-js";
import { StoppedChange } from "../change/StoppedChange.tsx";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { type RowContent, RowList } from "../components/Row.tsx";
import { Section } from "../shell/Page.tsx";
import type { Thing } from "./things.ts";

export function FirstThing(props: { thing: Thing }) {
  return (
    <Show
      when={props.thing.run}
      fallback={
        <Card
          title={props.thing.title}
          status={props.thing.status}
          actions={props.thing.href && <Button href={props.thing.href}>Find out why</Button>}
        >
          {props.thing.text}
        </Card>
      }
    >
      {(run) => <StoppedChange run={run()} />}
    </Show>
  );
}

const rowOf = ({ title, text, href }: Thing): RowContent => ({
  icon: "triangle-alert",
  title,
  detail: text,
  ...(href === undefined ? {} : { href, onPress: undefined }),
});

export function OtherThings(props: { things: readonly Thing[] }) {
  return (
    <Section title="After that">
      <RowList rows={props.things.map(rowOf)} />
    </Section>
  );
}
