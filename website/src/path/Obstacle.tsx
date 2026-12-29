import type { Obstacle as Found } from "@atrium/core";
import { type Element, Show } from "solid-js";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { hrefs } from "../router.ts";
import "./Obstacle.css";

export function TechnicalDetails(props: { children: Element }) {
  return (
    <details class="technical">
      <summary>Technical details</summary>
      <p>{props.children}</p>
    </details>
  );
}

export function Obstacle(props: { obstacle: Found }) {
  return (
    <>
      <Card
        title={props.obstacle.title}
        status={{ state: "failed", word: "Stops here" }}
        actions={
          props.obstacle.way && (
            <Button href={hrefs.path(props.obstacle.way)}>{props.obstacle.way.text}</Button>
          )
        }
      >
        {props.obstacle.text}
      </Card>
      <Show when={props.obstacle.detail}>
        {(detail) => <TechnicalDetails>{detail()}</TechnicalDetails>}
      </Show>
    </>
  );
}
