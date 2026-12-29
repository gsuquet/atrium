import { For } from "solid-js";
import "./PathSteps.css";

const steps = [
  { step: "ask", name: "Ask" },
  { step: "check", name: "Check" },
  { step: "follow", name: "Follow" },
  { step: "done", name: "Done" },
] as const;

export type Step = (typeof steps)[number]["step"];

export function PathSteps(props: { at: Step }) {
  const at = () => steps.findIndex(({ step }) => step === props.at);
  return (
    <ol class="path-steps" aria-label="Steps">
      <For each={steps}>
        {({ name }, index) => (
          <li class={{ past: index() < at() }} aria-current={index() === at() ? "step" : undefined}>
            {name}
          </li>
        )}
      </For>
    </ol>
  );
}
