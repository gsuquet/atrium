import type { Preparation, Shown } from "@atrium/core";
import { createSignal, For, Show } from "solid-js";
import { Button } from "../components/Button.tsx";
import { Facts } from "../components/Facts.tsx";
import { Warning } from "../components/Message.tsx";
import { PathSteps } from "../components/PathSteps.tsx";
import { TextQuestion } from "../components/Question.tsx";
import { StatusShape } from "../components/StatusMark.tsx";
import { Page, Section } from "../shell/Page.tsx";
import { Obstacle } from "./Obstacle.tsx";
import { Told } from "./Told.tsx";
import type { Walk } from "./walk.ts";

const presses: Record<string, string> = {
  project: "Start it",
  component: "Add it",
  endpoint: "Open it",
  live: "Put it live",
  back: "Go back",
  bring: "Bring it back",
};

const pressOf = ({ path }: Preparation, { toType, summary }: Shown) =>
  toType ? `Retire ${toType}` : (presses[path] ?? summary);

function Checked(props: { checks: Shown["checks"] }) {
  return (
    <Section title="Already checked">
      <ul class="checked">
        <For each={props.checks} keyed={false}>
          {(check) => (
            <li>
              <StatusShape state={check().state === "ok" ? "works" : "failed"} />
              <span>
                <span class="unseen">{check().state === "ok" ? "Fine: " : "Stops here: "}</span>
                {check().text}
              </span>
            </li>
          )}
        </For>
      </ul>
    </Section>
  );
}

export function CheckStep(props: { walk: Walk; preparation: Preparation; shown: Shown }) {
  const [typed, setTyped] = createSignal("");
  const obstacle = () =>
    props.preparation.state === "blocked" ? props.preparation.obstacle : undefined;
  const seen = () => (props.preparation.state === "ready" ? props.preparation.seen : undefined);
  const never = () => ("never" in props.shown.undo ? props.shown.undo.never : undefined);
  const wayBack = () => ("never" in props.shown.undo ? undefined : props.shown.undo.text);

  return (
    <Page title={props.shown.summary} back={{ label: "Paths", href: "/paths" }}>
      <div class="path-step">
        <div class="first">
          <PathSteps at="check" />
          <Told news={props.walk.news()} />
          <Section title="What changes">
            <Facts facts={props.shown.changes} />
          </Section>
          <For each={props.shown.warnings}>{(warning) => <Warning>{warning}</Warning>}</For>
          <Show when={never()}>
            {(why) => <Warning>You cannot undo this in Atrium. {why()}</Warning>}
          </Show>
          <Show when={obstacle()}>{(found) => <Obstacle obstacle={found()} />}</Show>
          <Show when={seen() && props.shown.toType}>
            {(name) => (
              <TextQuestion label={`Type ${name()} to go on`} value={typed()} onAnswer={setTyped} />
            )}
          </Show>
        </div>
        <div class="beside">
          <Show when={props.shown.checks.length > 0}>
            <Checked checks={props.shown.checks} />
          </Show>
          <Show when={wayBack()}>
            {(text) => (
              <Section title="If you change your mind">
                <p>You can undo it afterwards: {text()}.</p>
              </Section>
            )}
          </Show>
        </div>
        <div class="path-bar">
          <Show when={seen()}>
            {(what) => (
              <Button
                kind={props.shown.toType ? "danger" : "main"}
                off={props.walk.pressing()}
                onPress={() => props.walk.press(what(), props.shown.toType && typed())}
              >
                {pressOf(props.preparation, props.shown)}
              </Button>
            )}
          </Show>
          <Button kind="quiet" onPress={props.walk.backToAnswers}>
            Change something
          </Button>
        </div>
      </div>
    </Page>
  );
}
