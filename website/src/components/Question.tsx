import { createSignal, createUniqueId, type Element, For, Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import "./Question.css";

interface Asked {
  label: string;
  hint?: string;
  mistake?: string;
}

interface Typed extends Asked {
  value: string;
  onAnswer: (value: string) => void;
  optional?: boolean;
}

function Help(props: { id: string; hint?: string; mistake?: string }) {
  return (
    <div class="help" id={props.id}>
      <Show when={props.mistake}>
        <p class="mistake">
          <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M5.2 1.2h5.6l4 4v5.6l-4 4H5.2l-4-4V5.2ZM8 4.4v4.2M8 11.2v.1" />
          </svg>
          {props.mistake}
        </p>
      </Show>
      <Show when={props.hint}>
        <p>{props.hint}</p>
      </Show>
    </div>
  );
}

function Field(props: Typed & { type: "text" | "password"; children?: Element }) {
  const id = createUniqueId();
  return (
    <div class="question">
      <label for={id}>{props.label}</label>
      <div class="field">
        <input
          id={id}
          type={props.type}
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          required={!props.optional}
          aria-invalid={props.mistake ? "true" : undefined}
          aria-describedby={`${id}-help`}
          value={props.value}
          onInput={(event) => props.onAnswer(event.currentTarget.value)}
        />
        {props.children}
      </div>
      <Help id={`${id}-help`} hint={props.hint} mistake={props.mistake} />
    </div>
  );
}

export function TextQuestion(props: Typed) {
  return <Field {...props} type="text" />;
}

export function SecretQuestion(props: Typed) {
  const [shown, setShown] = createSignal(false);
  return (
    <Field {...props} type={shown() ? "text" : "password"}>
      <button type="button" class="show" onClick={() => setShown(!shown())}>
        {shown() ? "Hide" : "Show"}
        <span class="unseen"> {props.label}</span>
      </button>
    </Field>
  );
}

function Choices(
  props: Asked & {
    type: "radio" | "checkbox";
    options: readonly string[];
    isChosen: (option: string) => boolean;
    onChoose: (option: string) => void;
  },
) {
  const id = createUniqueId();
  return (
    <fieldset class="question" aria-describedby={`${id}-help`}>
      <legend>{props.label}</legend>
      <div class="choices">
        <For each={props.options}>
          {(option) => (
            <label>
              <input
                type={props.type}
                name={id}
                value={option}
                checked={props.isChosen(option)}
                aria-invalid={props.mistake ? "true" : undefined}
                onChange={() => props.onChoose(option)}
              />
              <Icon name="check" size={18} />
              {option}
            </label>
          )}
        </For>
      </div>
      <Help id={`${id}-help`} hint={props.hint} mistake={props.mistake} />
    </fieldset>
  );
}

export function OneAnswer(
  props: Asked & {
    options: readonly string[];
    value: string;
    onAnswer: (value: string) => void;
  },
) {
  return (
    <Show
      when={props.options.length > 1}
      fallback={
        <div class="question">
          <strong>{props.label}</strong>
          <span>{props.value}</span>
          <Show when={props.hint}>
            <p class="help">{props.hint}</p>
          </Show>
        </div>
      }
    >
      <Choices
        {...props}
        type="radio"
        isChosen={(option) => option === props.value}
        onChoose={props.onAnswer}
      />
    </Show>
  );
}

export function SeveralAnswers(
  props: Asked & {
    options: readonly string[];
    values: readonly string[];
    onAnswer: (values: string[]) => void;
  },
) {
  const isChosen = (option: string) => props.values.includes(option);
  return (
    <Choices
      {...props}
      type="checkbox"
      isChosen={isChosen}
      onChoose={(changed) =>
        props.onAnswer(props.options.filter((option) => isChosen(option) !== (option === changed)))
      }
    />
  );
}
