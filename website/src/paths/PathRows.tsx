import type { PathAnswer } from "@atrium/core";
import { For } from "solid-js";
import { Row, Rows } from "../components/Row.tsx";
import { hrefs } from "../router.ts";
import { iconOfPath } from "../states.ts";

export function PathRows(props: { paths: readonly PathAnswer[] }) {
  return (
    <Rows>
      <For each={props.paths} keyed={({ id }) => id}>
        {(path) => (
          <Row
            icon={iconOfPath(path().id)}
            title={path().name}
            detail={path().obstacle?.title ?? path().gives}
            status={path().obstacle && { state: "not-yet", word: "Not yet" }}
            href={hrefs.path({ path: path().id })}
          />
        )}
      </For>
    </Rows>
  );
}
