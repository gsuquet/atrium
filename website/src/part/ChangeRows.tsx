import type { Run } from "@atrium/core";
import { For } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Row, Rows } from "../components/Row.tsx";
import { hrefs } from "../router.ts";
import { iconOfPath, statusOfRun } from "../states.ts";
import { by, when } from "../words.ts";

export function ChangeRows(props: { changes: readonly Run[]; at?: (at: string) => string }) {
  const { me } = useAtrium();
  const detail = (run: Run) => `By ${by(run.by, me().name)}, ${(props.at ?? when)(run.at)}`;
  return (
    <Rows>
      <For each={props.changes} keyed={({ id }) => id}>
        {(run) => (
          <Row
            title={run().summary}
            detail={detail(run())}
            icon={iconOfPath(run().path)}
            status={statusOfRun(run())}
            href={hrefs.change(run().id)}
          />
        )}
      </For>
    </Rows>
  );
}
