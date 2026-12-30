import { calledFirst, type ProjectSeen } from "@atrium/core";
import { Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Card } from "../components/Card.tsx";
import { Mistakes } from "../components/Mistakes.tsx";
import { mistake } from "../states.ts";
import { faultsOf } from "./state.ts";

export function PartlyRead(props: { project: ProjectSeen }) {
  const atrium = useAtrium();
  const faults = () => faultsOf(atrium, props.project.name);
  const what = () => {
    if (faults().length > 1) return `${faults().length} files have a mistake. Correct them in Git.`;
    return faults().length === 1
      ? "A file has a mistake. Correct it in Git."
      : `A file has a mistake. ${calledFirst(props.project.owner)} can correct it in Git.`;
  };
  return (
    <Show when={props.project.partlyRead}>
      <Card title="Not everything of this project could be read" status={mistake}>
        {what()}
      </Card>
      <Show when={faults().length > 0}>
        <Mistakes mistakes={faults()} />
      </Show>
    </Show>
  );
}
