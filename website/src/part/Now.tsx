import type { Run } from "@atrium/core";
import { Match, Switch } from "solid-js";
import { StoppedChange } from "../change/StoppedChange.tsx";
import { ChangeRows } from "../components/ChangeRows.tsx";
import { currentOf, isStopped } from "../states.ts";

export function Now(props: { changes: readonly Run[] }) {
  const change = () => currentOf(props.changes);
  const stopped = () => [change()].find((run) => run !== undefined && isStopped(run));
  return (
    <Switch>
      <Match when={stopped()}>{(run) => <StoppedChange run={run()} />}</Match>
      <Match when={change()}>{(run) => <ChangeRows changes={[run()]} />}</Match>
    </Switch>
  );
}
