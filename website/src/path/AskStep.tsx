import type { Preparation, Question } from "@atrium/core";
import { createSignal, For, flush, Show } from "solid-js";
import { Blocked } from "../api.ts";
import { useAtrium } from "../atrium.ts";
import { Button, TextButton } from "../components/Button.tsx";
import { Warning } from "../components/Message.tsx";
import { PathSteps } from "../components/PathSteps.tsx";
import { hrefs } from "../router.ts";
import { Page, Section } from "../shell/Page.tsx";
import { Asked, AskedPlace, answerInWords } from "./Asked.tsx";
import { Obstacle } from "./Obstacle.tsx";
import { PathBar } from "./PathBar.tsx";
import { Told } from "./Told.tsx";
import { shownIn, type Walk } from "./walk.ts";

const isPlace = ({ key }: Question) => key === "place";
const canChange = ({ choices, refused }: Question) =>
  !choices || choices.length + (refused?.length ?? 0) > 1;

const silence = (problem: unknown) =>
  problem instanceof Blocked ? problem.message : "Atrium does not answer";

const wrong = '[aria-invalid="true"], .where-it-runs button';

function Chosen(props: { questions: Question[]; onChange: (key: string) => void }) {
  return (
    <Section title="Already chosen for you">
      <ul class="rows already-chosen">
        <For each={props.questions} keyed={(question) => question.key}>
          {(question) => (
            <li>
              <span>
                <small>{question().label}</small>
                <strong>{answerInWords(question())}</strong>
              </span>
              <Show when={canChange(question())}>
                <TextButton onPress={() => props.onChange(question().key)}>
                  Change<span class="unseen"> {question().label}</span>
                </TextButton>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </Section>
  );
}

export function AskStep(props: { walk: Walk; preparation: Preparation }) {
  const { paths } = useAtrium();
  const [opened, setOpened] = createSignal<readonly string[]>([]);
  let form!: HTMLFormElement;
  let unanswered!: HTMLDivElement;

  const gives = () => {
    const path = paths().find(({ id }) => id === props.preparation.path);
    return path && `${path.gives}.`;
  };
  const questions = () => props.preparation.questions.filter((one) => !isPlace(one));
  const isOpen = (question: Question) =>
    question.fault !== undefined ||
    opened().includes(question.key) ||
    props.walk.hasChanged(question.key);
  const chosen = () => questions().filter((question) => !isOpen(question));
  const obstacle = () =>
    props.preparation.state === "blocked" && !shownIn(props.preparation)
      ? props.preparation.obstacle
      : undefined;
  const answering = (question: Question) => ({
    question,
    value: props.walk.answers()[question.key] ?? question.value,
    showsFault: question.given || props.walk.asked(),
    onAnswer: (value: string | string[]) => props.walk.answer(question.key, value),
  });

  const open = (key: string) => {
    setOpened([...opened(), key]);
    flush();
    const box = form.querySelector(`[data-question="${key}"]`);
    const chosen = box?.querySelector<HTMLElement>("input:checked");
    (chosen ?? box?.querySelector<HTMLElement>("input, a"))?.focus();
  };
  const check = async () => {
    const outcome = await props.walk.check();
    if (outcome === "wrong") form.querySelector<HTMLElement>(wrong)?.focus();
    if (outcome === "no-answer") unanswered.focus();
  };

  return (
    <Page
      title={props.preparation.name}
      back={{ label: "Paths", href: hrefs.paths() }}
      lead={gives()}
    >
      <form
        class="path-step"
        ref={form}
        onSubmit={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
          event.preventDefault();
          if (!event.isComposing && !obstacle()) check();
        }}
      >
        <div class="first">
          <PathSteps at="ask" />
          <Told news={props.walk.news()} />
          <For each={questions().filter(isOpen)} keyed={(question) => question.key}>
            {(question) => (
              <div class="asked" data-question={question().key}>
                <Asked {...answering(question())} />
              </div>
            )}
          </For>
          <Show when={chosen().length > 0}>
            <Chosen questions={chosen()} onChange={open} />
          </Show>
          <Show when={obstacle()}>{(found) => <Obstacle obstacle={found()} />}</Show>
          <Show when={props.walk.useful()}>
            {(answers) => (
              <div>
                <Button kind="quiet" onPress={() => props.walk.answerAll(answers())}>
                  Leave it out
                </Button>
              </div>
            )}
          </Show>
        </div>
        <Show when={props.preparation.questions.find(isPlace)}>
          {(question) => (
            <div class="beside">
              <Section title={question().label}>
                <AskedPlace {...answering(question())} />
              </Section>
            </div>
          )}
        </Show>
        <div class="unanswered" role="status" tabindex="-1" ref={unanswered}>
          <Show when={props.walk.problem()}>
            {(problem) => (
              <Warning>{silence(problem())}. Your answers are kept. Try again in a moment.</Warning>
            )}
          </Show>
        </div>
        <Show when={!obstacle()}>
          <PathBar walk={props.walk}>
            <Button onPress={check}>Check it</Button>
          </PathBar>
        </Show>
      </form>
    </Page>
  );
}
