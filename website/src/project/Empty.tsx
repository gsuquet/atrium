import type { ProjectSeen } from "@atrium/core";
import { Show } from "solid-js";
import { Button } from "../components/Button.tsx";
import { hrefs } from "../router.ts";
import { Section } from "../shell/Page.tsx";
import { mayAdd, partsOf } from "../things.ts";

export const isEmpty = (project: ProjectSeen) =>
  !project.partlyRead && partsOf(project).length + project.endpoints.length === 0;

export function Empty(props: { project: ProjectSeen }) {
  return (
    <Section title="Nothing is in it yet">
      <p>A component is what runs, such as a web app or a service.</p>
      <Show when={mayAdd(props.project)}>
        <div>
          <Button
            href={hrefs.path({ path: "component", answers: { project: props.project.name } })}
          >
            Add a component
          </Button>
        </div>
      </Show>
    </Section>
  );
}
