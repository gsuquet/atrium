import type { ProjectSeen } from "@atrium/core";
import { type Accessor, createMemo, type Element, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { NotFound } from "./NotFound.tsx";

export function OnePart<T>(props: {
  project: string | undefined;
  kind: "components" | "resources" | "endpoints";
  name: string | undefined;
  find: (project: ProjectSeen) => T | undefined;
  children: (found: Accessor<{ project: ProjectSeen; thing: T }>) => Element;
}) {
  const { projects } = useAtrium();
  const found = createMemo(() => {
    const project = projects().projects.find(({ name }) => name === props.project);
    const thing = project && props.find(project);
    return project && thing && { project, thing };
  });
  return (
    <Show
      when={found()}
      fallback={
        <NotFound project={props.project ?? ""} kind={props.kind} name={props.name ?? ""} />
      }
    >
      {(found) => props.children(found)}
    </Show>
  );
}
