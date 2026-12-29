import { For, Show } from "solid-js";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { Icon } from "../components/Icon.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { Section } from "../shell/Page.tsx";
import type { Thing } from "./things.ts";
import "./Things.css";

export function FirstThing(props: { thing: Thing }) {
  return (
    <Card
      title={props.thing.title}
      status={props.thing.status}
      actions={
        props.thing.links.length > 0 && (
          <For each={props.thing.links} keyed={false}>
            {(link, index) => (
              <Button kind={index === 0 ? "main" : "quiet"} href={link().href}>
                {link().label}
              </Button>
            )}
          </For>
        )
      }
    >
      {props.thing.text}
    </Card>
  );
}

function ThingWithoutALink(props: { thing: Thing }) {
  return (
    <div class="thing">
      <Icon name="triangle-alert" size={22} />
      <span>
        <strong>{props.thing.title}</strong>
        <small>{props.thing.text}</small>
      </span>
    </div>
  );
}

export function OtherThings(props: { things: readonly Thing[] }) {
  return (
    <Section title="After that">
      <Rows>
        <For each={props.things} keyed={(thing) => `${thing.title} ${thing.text}`}>
          {(thing) => (
            <Show when={thing().links[0]} fallback={<ThingWithoutALink thing={thing()} />}>
              {(link) => (
                <Row
                  icon="triangle-alert"
                  title={thing().title}
                  detail={thing().text}
                  href={link().href}
                />
              )}
            </Show>
          )}
        </For>
      </Rows>
    </Section>
  );
}
