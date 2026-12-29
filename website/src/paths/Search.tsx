import { createUniqueId } from "solid-js";
import { Icon } from "../components/Icon.tsx";
import "./Search.css";

export function Search(props: {
  label: string;
  hint: string;
  value: string;
  onFind: (words: string) => void;
  field: (field: HTMLInputElement) => void;
}) {
  const id = createUniqueId();
  return (
    <search class="search">
      <div>
        <Icon name="search" />
        <input
          type="search"
          ref={props.field}
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          enterkeyhint="search"
          aria-label={props.label}
          aria-describedby={id}
          value={props.value}
          onInput={(event) => props.onFind(event.currentTarget.value)}
        />
      </div>
      <small id={id}>{props.hint}</small>
    </search>
  );
}
