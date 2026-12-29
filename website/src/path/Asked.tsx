import type { Choice, Question } from "@atrium/core";
import { For, Match, Show, Switch } from "solid-js";
import { TextButton } from "../components/Button.tsx";
import { OneAnswer, SeveralAnswers, TextQuestion } from "../components/Question.tsx";
import { WhereItRuns } from "../components/WhereItRuns.tsx";

export interface Answering {
  question: Question;
  value: string | readonly string[];
  showsFault: boolean;
  onAnswer: (value: string | string[]) => void;
}

const isTwice = (choices: readonly Choice[], { text }: Choice) =>
  choices.filter((one) => one.text === text).length > 1;

const nameOf = (choices: readonly Choice[], choice: Choice) =>
  isTwice(choices, choice) ? `${choice.text} (${choice.value})` : choice.text;

const without = (sentence: string) => sentence.replace(/\.$/, "");

export function answerInWords({ choices = [], value }: Question): string {
  const chosen = choices.find((choice) => choice.value === value);
  return chosen ? nameOf(choices, chosen) : [value].flat().join(", ");
}

function Refused(props: { question: Question }) {
  return (
    <Show when={props.question.refused?.length}>
      <div class="refused">
        <strong>Not possible</strong>
        <ul>
          <For each={props.question.refused} keyed={false}>
            {(one) => (
              <li>
                {one().text}. {one().why}
              </li>
            )}
          </For>
        </ul>
      </div>
    </Show>
  );
}

export function Asked(props: Answering) {
  const choices = () => props.question.choices ?? [];
  const names = () => choices().map((choice) => nameOf(choices(), choice));
  const chosen = () => choices().find(({ value }) => value === props.value);
  const mistake = () => (props.showsFault ? props.question.fault : undefined);
  const hint = () => [props.question.hint, chosen()?.hint].filter(Boolean).join(" ");
  const answerCalled = (name: string) =>
    choices().find((choice) => nameOf(choices(), choice) === name)?.value ?? name;
  return (
    <>
      <Switch>
        <Match when={props.question.several}>
          <SeveralAnswers
            label={props.question.label}
            hint={props.question.hint}
            mistake={mistake()}
            options={names()}
            values={choices()
              .filter(({ value }) => props.value.includes(value))
              .map((choice) => nameOf(choices(), choice))}
            onAnswer={(answers) => props.onAnswer(answers.map(answerCalled))}
          />
        </Match>
        <Match when={choices().length === 1 && (props.question.given || props.question.fault)}>
          <SeveralAnswers
            label={props.question.label}
            hint={hint()}
            mistake={mistake()}
            options={names()}
            values={chosen() ? names() : []}
            onAnswer={([name]) => props.onAnswer(name ? answerCalled(name) : "")}
          />
        </Match>
        <Match when={props.question.choices}>
          <OneAnswer
            label={props.question.label}
            hint={hint()}
            mistake={mistake()}
            options={names()}
            value={answerInWords({ ...props.question, value: props.value })}
            onAnswer={(name) => props.onAnswer(answerCalled(name))}
          />
        </Match>
        <Match when={true}>
          <TextQuestion
            label={props.question.label}
            hint={props.question.hint}
            mistake={mistake()}
            value={`${props.value}`}
            onAnswer={props.onAnswer}
          />
        </Match>
      </Switch>
      <Show when={chosen()?.link}>
        {(link) => <TextButton href={`https://${link()}`}>Open {chosen()?.text}</TextButton>}
      </Show>
      <Refused question={props.question} />
    </>
  );
}

function placeIn({ text, hint = "" }: Choice) {
  const whole = without(hint);
  const [why = "", ...cost] = whole.split(". ");
  return { name: text, why, cost: cost.join(". "), whole };
}

export function AskedPlace(props: Answering) {
  const places = () => (props.question.choices ?? []).map(placeIn);
  const refused = () => props.question.refused ?? [];
  const named = () =>
    [...(props.question.choices ?? []), ...refused()].find(({ value }) => value === props.value);
  const chosen = () => named()?.text ?? `${props.value}`;
  const impossible = () => [
    ...refused().map(({ text, why }) => ({ name: text, why: without(why) })),
    ...(named() ? [] : [{ name: chosen(), why: without(props.question.fault ?? "") }]),
  ];
  return (
    <Show when={places()[0]}>
      {(suggested) => (
        <WhereItRuns
          suggested={suggested()}
          others={places()
            .slice(1)
            .map(({ name, whole }) => ({ name, cost: whole }))}
          impossible={impossible()}
          chosen={chosen()}
          onChoose={(name) => {
            const place = props.question.choices?.find(({ text }) => text === name);
            if (place) props.onAnswer(place.value);
          }}
        />
      )}
    </Show>
  );
}
