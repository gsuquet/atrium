import { createSignal } from "solid-js";
import { Actions, Button } from "../components/Button.tsx";

export function OpenIt(props: { address: string }) {
  const [result, setResult] = createSignal<"" | "Copied" | "Not copied">("");
  const href = () => `https://${props.address}`;
  const copy = async () => {
    setResult("");
    try {
      await navigator.clipboard.writeText(href());
      setResult("Copied");
    } catch {
      setResult("Not copied");
    }
  };
  return (
    <div>
      <Actions>
        <Button href={href()}>Open it</Button>
        <Button kind="quiet" onPress={copy}>
          Copy the address
        </Button>
      </Actions>
      <small role="status">{result()}</small>
    </div>
  );
}
