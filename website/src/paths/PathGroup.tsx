import type { PathAnswer } from "@atrium/core";
import { Fold } from "../components/Fold.tsx";
import { list } from "../words.ts";
import { PathRows } from "./PathRows.tsx";

const named = 3;

function namesOf(paths: readonly PathAnswer[]) {
  const names = paths.map(({ name }) => name);
  const more = names.length - named;
  return more > 0 ? `${names.slice(0, named).join(", ")} and ${more} more` : list(names);
}

export function PathGroup(props: { name: string; paths: readonly PathAnswer[] }) {
  return (
    <Fold title={props.name} detail={namesOf(props.paths)}>
      <PathRows paths={props.paths} />
    </Fold>
  );
}
