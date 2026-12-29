import { For } from "solid-js";
import "./Facts.css";

export function Facts(props: { facts: readonly { name: string; value: string }[] }) {
  return (
    <dl class="facts">
      <For each={props.facts} keyed={false}>
        {(fact) => (
          <div>
            <dt>{fact().name}</dt>
            <dd>{fact().value}</dd>
          </div>
        )}
      </For>
    </dl>
  );
}

export function Numbers(props: { numbers: readonly { value: string; detail: string }[] }) {
  return (
    <ul class="numbers">
      <For each={props.numbers} keyed={false}>
        {(number) => (
          <li>
            <strong>{number().value}</strong>
            <small>{number().detail}</small>
          </li>
        )}
      </For>
    </ul>
  );
}
