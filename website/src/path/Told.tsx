import { type Element, Match, onSettled, Show, Switch } from "solid-js";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { Warning } from "../components/Message.tsx";
import { hrefs } from "../router.ts";
import { Obstacle } from "./Obstacle.tsx";
import type { News } from "./press.ts";

function Focused(props: { children: Element }) {
  let box!: HTMLDivElement;
  onSettled(() => {
    box.focus({ preventScroll: true });
    box.scrollIntoView?.({ block: "center" });
  });
  return (
    <div class="told" tabindex="-1" ref={box}>
      {props.children}
    </div>
  );
}

const LookInActivity = () => (
  <Button kind="quiet" href={hrefs.activity()}>
    Look in Activity
  </Button>
);

export function Told(props: { news?: News }) {
  const refused = () => (props.news?.kind === "refused" ? props.news.obstacle : undefined);
  return (
    <Show when={props.news?.kind !== "wrong-name" && props.news} keyed>
      {(news) => (
        <Focused>
          <Switch>
            <Match when={news.kind === "changed"}>
              <Warning>
                Something changed since you looked. Nothing of yours was saved. Look at it again.
              </Warning>
            </Match>
            <Match when={news.kind === "changed-after-lost"}>
              <Warning>
                Something changed since you looked. Your first press may have been saved. Look in
                Activity before you press again.
              </Warning>
              <LookInActivity />
            </Match>
            <Match when={news.kind === "lost"}>
              <Card
                title="Atrium does not answer"
                status={{ state: "failed", word: "No answer" }}
                actions={<LookInActivity />}
              >
                It may be saved already. Look in Activity before you press again.
              </Card>
            </Match>
            <Match when={refused()}>{(obstacle) => <Obstacle obstacle={obstacle()} />}</Match>
          </Switch>
        </Focused>
      )}
    </Show>
  );
}
