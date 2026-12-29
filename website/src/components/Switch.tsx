import { For } from "solid-js";
import "./Switch.css";

export function Switch<Choice extends string>(props: {
  label: string;
  choices: readonly Choice[];
  chosen: NoInfer<Choice>;
  onChoose: (choice: Choice) => void;
}) {
  return (
    <fieldset class="switch" aria-label={props.label}>
      <For each={props.choices}>
        {(choice) => (
          <button
            type="button"
            aria-pressed={choice === props.chosen ? "true" : "false"}
            onClick={() => props.onChoose(choice)}
          >
            {choice}
          </button>
        )}
      </For>
    </fieldset>
  );
}
