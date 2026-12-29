import type { ProjectSeen } from "@atrium/core";
import { Show } from "solid-js";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { hrefs } from "../router.ts";
import { retired } from "../states.ts";
import { day } from "../words.ts";

export const wayBack = (project: string) =>
  hrefs.path({ path: "bring", answers: { what: `project:${project}` } });

export function howLong({ retired: gone, may, owner }: ProjectSeen) {
  if (!gone) return "";
  if (!gone.comesBack) return `It was kept until ${day(gone.until)}. It cannot come back.`;
  return may === "own"
    ? `You can bring it back until ${day(gone.until)}.`
    : `Only ${owner} can bring it back, until ${day(gone.until)}.`;
}

export const mayComeBack = ({ retired: gone, may }: ProjectSeen) =>
  gone?.comesBack === true && may === "own";

export function RetiredCard(props: { project: ProjectSeen }) {
  return (
    <Show when={props.project.retired}>
      <Card
        title={`${props.project.name} is retired`}
        status={retired}
        actions={
          mayComeBack(props.project) && (
            <Button href={wayBack(props.project.name)}>Bring it back</Button>
          )
        }
      >
        Nothing of it runs. {howLong(props.project)}
      </Card>
    </Show>
  );
}
