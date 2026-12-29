import type { Element } from "solid-js";
import type { Walk } from "./walk.ts";

export function PathBar(props: { walk: Walk; children: Element }) {
  const words = () => {
    if (props.walk.pressing()) return "Saving it";
    return props.walk.checking() ? "Checking it" : "";
  };
  return (
    <div class="path-bar">
      <p role="status">{words()}</p>
      {props.children}
    </div>
  );
}
