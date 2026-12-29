import type { Run } from "@atrium/core";
import { For } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { hrefs } from "../router.ts";
import { iconOfPath, statusOfRun } from "../states.ts";
import { by, hour, when } from "../words.ts";
import { Row, Rows } from "./Row.tsx";

export function ChangeRows(props: { changes: readonly Run[]; underItsDay?: boolean }) {
  const { me } = useAtrium();
  const time = (at: string) => (props.underItsDay ? `at ${hour(at)}` : when(at));
  return (
    <Rows>
      <For each={props.changes} keyed={({ id }) => id}>
        {(run) => (
          <Row
            title={run().summary}
            detail={`By ${by(run().by, me().name)}, ${time(run().at)}`}
            icon={iconOfPath(run().path)}
            status={run().state === "done" ? undefined : statusOfRun(run())}
            href={hrefs.change(run().id)}
          />
        )}
      </For>
    </Rows>
  );
}
