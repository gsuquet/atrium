import { createSignal, Show } from "solid-js";
import { Actions, Button } from "../components/Button.tsx";
import { linkTo } from "../outside.ts";

export function OpenIt(props: { address: string }) {
  const [result, setResult] = createSignal<"" | "Copied" | "Not copied">("");
  const copy = async () => {
    setResult("");
    try {
      await navigator.clipboard.writeText(`https://${props.address}`);
      setResult("Copied");
    } catch {
      setResult("Not copied");
    }
  };
  return (
    <div>
      <Actions>
        <Show when={linkTo(props.address)}>{(href) => <Button href={href()}>Open it</Button>}</Show>
        <Button kind="quiet" onPress={copy}>
          Copy the address
        </Button>
      </Actions>
      <small role="status">{result()}</small>
    </div>
  );
}
