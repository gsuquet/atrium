import { Show } from "solid-js";
import { Actions, Button } from "../components/Button.tsx";
import { createCopy } from "../copy.ts";
import { linkTo } from "../outside.ts";

export function OpenIt(props: { address: string }) {
  const { result, copy } = createCopy(() => `https://${props.address}`);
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
