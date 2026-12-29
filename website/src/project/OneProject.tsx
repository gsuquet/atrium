import type { ProjectSeen } from "@atrium/core";
import { type Accessor, type Element, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Page } from "../shell/Page.tsx";
import { NothingHere } from "../shell/Problem.tsx";
import { Faults } from "./Faults.tsx";
import { faultsOf, mistake } from "./state.ts";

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
            back={{ label: "Projects", href: "/projects" }}
            icon="folder"
            status={mistake}
            lead="Atrium cannot read this project."
          >
            <Faults faults={faults()} />
          </Page>
        </Show>
      }
    >
      {(project) => props.children(project)}
    </Show>
  );
}
