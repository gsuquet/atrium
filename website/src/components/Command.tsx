import { createSignal } from "solid-js";
import "./Command.css";

export function Command(props: { children: string }) {
  const [result, setResult] = createSignal<"" | "Copied" | "Not copied">("");
  const copy = async () => {
    setResult("");
    try {
      await navigator.clipboard.writeText(props.children);
      setResult("Copied");
    } catch {
      setResult("Not copied");
    }
  };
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
