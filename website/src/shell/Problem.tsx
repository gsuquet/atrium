import { Show } from "solid-js";
import { Blocked, NotSignedIn, NotThere } from "../api.ts";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { hrefs, leave } from "../router.ts";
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

function Back(props: { error: unknown; onRetry: () => void }) {
  const retry = () => {
    leave();
    props.onRetry();
  };
  return (
    <Show
      when={props.error instanceof NotSignedIn}
      fallback={
        <Button kind="quiet" onPress={retry}>
          Try again
        </Button>
      }
    >
      <Button onPress={() => location.reload()}>Load the page again</Button>
    </Show>
  );
}

export function Problem(props: { error: unknown; notForYou?: boolean; onRetry: () => void }) {
  const obstacle = () => (props.error instanceof Blocked ? props.error.obstacle : undefined);
  const title = () => {
    if (props.notForYou) return "This page is not for you";
    return obstacle() ? "You cannot go on yet" : "Atrium does not answer";
  };
  return (
    <Show when={!(props.error instanceof NotThere)} fallback={<NothingHere />}>
      <Page title={title()}>
        <div role="alert">
          <Card
            title={obstacle()?.title ?? "Not everything could be read"}
            status={{ state: "failed", word: obstacle() ? "Stops here" : "No answer" }}
            actions={
              <Show
                when={!props.notForYou}
                fallback={
                  <Button kind="quiet" href="/">
                    Go to Home
                  </Button>
                }
              >
                <Show when={obstacle()?.way}>
                  {(way) => <Button href={hrefs.path(way())}>{way().text}</Button>}
                </Show>
                <Back {...props} />
              </Show>
            }
          >
            {obstacle()?.text ?? "Try again in a moment."}
          </Card>
        </div>
      </Page>
    </Show>
  );
}
