import type { Run } from "@atrium/core";
import { Match, Switch } from "solid-js";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { hrefs } from "../router.ts";
import { ChangeRows } from "./ChangeRows.tsx";
import { currentOf, sentence } from "./things.ts";

const stopped = (run?: Run) => (run?.state === "stopped" ? run : undefined);
const moving = (run?: Run) => (run?.state === "stopped" ? undefined : run);

export function Now(props: { changes: readonly Run[] }) {
  const change = () => currentOf(props.changes);
  return (
    <Switch>
      <Match when={stopped(change())}>
        {(run) => (
          <Card
            title={`Not done: ${run().summary}`}
            status={{ state: "failed", word: "Stopped" }}
            actions={
              <Button kind="quiet" href={hrefs.change(run().id)}>
                See this change
              </Button>
            }
          >
            {sentence(run().stopped.why)} {sentence(run().stopped.stays)}
          </Card>
        )}
      </Match>
      <Match when={moving(change())}>{(run) => <ChangeRows changes={[run()]} />}</Match>
    </Switch>
  );
}
