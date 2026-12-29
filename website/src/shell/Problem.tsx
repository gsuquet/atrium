import { Show } from "solid-js";
import { Blocked, NotThere } from "../api.ts";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { hrefs } from "../router.ts";
import { Page } from "./Page.tsx";

export function NothingHere(props: { what?: string }) {
  return (
    <Page title="Nothing here" back={{ label: "Home", href: "/" }}>
      <p>
        {props.what ?? "This page"} does not exist, or you may not look at it. Check the address, or
        ask its owner.
      </p>
    </Page>
  );
}

export function Problem(props: { error: unknown; onRetry: () => void }) {
  const obstacle = () => (props.error instanceof Blocked ? props.error.obstacle : undefined);
  return (
    <Show when={!(props.error instanceof NotThere)} fallback={<NothingHere />}>
      <Page title={obstacle() ? "You cannot go on yet" : "Atrium does not answer"}>
        <div role="alert">
          <Card
            title={obstacle()?.title ?? "Nothing could be read"}
            status={{ state: "failed", word: obstacle() ? "Stops here" : "No answer" }}
            actions={
              <>
                <Show when={obstacle()?.way}>
                  {(way) => <Button href={hrefs.path(way())}>{way().text}</Button>}
                </Show>
                <Button kind="quiet" onPress={props.onRetry}>
                  Try again
                </Button>
              </>
            }
          >
            {obstacle()?.text ?? "Nothing of yours changed. Try again in a moment."}
          </Card>
        </div>
      </Page>
    </Show>
  );
}
