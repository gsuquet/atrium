import type { ProjectSeen } from "@atrium/core";
import { Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { hrefs } from "../router.ts";
import { retired } from "../states.ts";
import { by, day } from "../words.ts";
import type { Part, Placed } from "./things.ts";

function goneOf({ project, thing }: Placed<Part>) {
  const { name, retired: whole } = project;
  if (whole) return { ...whole, name, what: `project:${name}`, may: project.may === "own" };
  const { name: what, retired: alone } = thing;
  return alone && { ...alone, name: what, what, may: project.may !== "look" };
}

export function Gone(props: { project: ProjectSeen; thing: Part }) {
  const { me } = useAtrium();
  const gone = () => goneOf(props);
  const kept = () =>
    gone()?.comesBack
      ? `It can come back until ${day(gone()?.until ?? "")}. After that day, nothing of it is kept.`
      : `It was kept until ${day(gone()?.until ?? "")}, and cannot come back.`;
  return (
    <Show when={gone()}>
      {(found) => (
        <Card
          title={`${found().name} is retired`}
          status={retired}
          actions={
            <Show when={found().may && found().comesBack}>
              <Button href={hrefs.path({ path: "bring", answers: { what: found().what } })}>
                Bring it back
              </Button>
            </Show>
          }
        >
          By {by(found().by, me().name)}, on {day(found().on)}. {kept()}
        </Card>
      )}
    </Show>
  );
}
