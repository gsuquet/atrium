import { createCopy } from "../copy.ts";
import "./Command.css";

export function Command(props: { children: string }) {
  const { result, copy } = createCopy(() => props.children);
  return (
    <div class="command inset">
      <code>{props.children}</code>
      <button type="button" onClick={copy}>
        Copy<span class="unseen"> the command</span>
      </button>
      <span class="copied" role="status">
        {result()}
      </span>
    </div>
  );
}
