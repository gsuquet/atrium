import type { ProjectSeen } from "@atrium/core";
import { type Accessor, type Element, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Mistakes } from "../components/Mistakes.tsx";
import { hrefs } from "../router.ts";
import { Page } from "../shell/Page.tsx";
import { NothingHere } from "../shell/Problem.tsx";
import { mistake } from "../states.ts";
import { faultsOf } from "./state.ts";

export function OneProject(props: {
  name: string;
  children: (project: Accessor<ProjectSeen>) => Element;
}) {
  const atrium = useAtrium();
  const faults = () => faultsOf(atrium, props.name);
  return (
    <Show
      when={atrium.projects().projects.find(({ name }) => name === props.name)}
      fallback={
        <Show when={faults().length > 0} fallback={<NothingHere what="This project" />}>
          <Page
            title={props.name}
            back={{ label: "Projects", href: hrefs.projects() }}
            icon="folder"
            status={mistake}
            lead="Atrium cannot read this project. Correct it in Git."
          >
            <Mistakes mistakes={faults()} />
          </Page>
        </Show>
      }
    >
      {(project) => props.children(project)}
    </Show>
  );
}
