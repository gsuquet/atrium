import { createEffect, createUniqueId, For, Show } from "solid-js";
import "./WhereItRuns.css";

export function WhereItRuns(props: {
  suggested: { name: string; why: string; cost: string };
  others: readonly { name: string; cost: string }[];
  impossible: readonly { name: string; why: string }[];
  chosen?: string;
  onChoose: (name: string) => void;
}) {
  const id = createUniqueId();
  let choice!: HTMLParagraphElement;
  let pressed = false;

  createEffect(
    () => props.chosen,
    () => {
      if (pressed && document.activeElement === document.body) {
        choice.focus();
      }
      pressed = false;
    },
  );
  const own = () => props.others.find(({ name }) => name === props.chosen);
  const now = () => {
    const { suggested } = props;
    const other = own();
    const gone = props.impossible.find(({ name }) => name === props.chosen);
    if (gone) {
      return { by: "You chose", cost: "Choose another one", ...gone };
    }
    return other
      ? { by: "You chose", why: `Atrium would take ${suggested.name}`, ...other }
      : { by: "Atrium suggests", ...suggested };
  };
  const rest = () => {
    const { suggested } = props;
    return now().name !== suggested.name
      ? [
          { name: suggested.name, cost: `Suggested, ${suggested.cost}` },
          ...props.others.filter(({ name }) => name !== props.chosen),
        ]
      : props.others;
  };
  return (
    <fieldset class="where-it-runs" aria-label="Where it runs">
      <div aria-live="polite">
        <h3>{now().by}</h3>
        <p class="chosen" tabindex="-1" ref={choice}>
          {now().name}
        </p>
        <p>
          {now().why}. {now().cost}.
        </p>
      </div>
      <Show when={rest().length > 0}>
        <div>
          <h3 id={id}>These work too</h3>
          <ul aria-labelledby={id}>
            <For each={rest()} keyed={false}>
              {(other) => (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      pressed = true;
                      props.onChoose(other().name);
                    }}
                  >
                    <strong>{other().name}</strong>
                    <small>{other().cost}</small>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
      <Show when={props.impossible.length > 0}>
        <div>
          <h3>Not possible</h3>
          <For each={props.impossible} keyed={false}>
            {(other) => (
              <p class="impossible">
                {other().name}. {other().why}.
              </p>
            )}
          </For>
        </div>
      </Show>
    </fieldset>
  );
}
