import type { KeptSeen } from "@atrium/core";
import { For } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Row, Rows } from "../components/Row.tsx";
import { hrefs } from "../router.ts";
import { iconOfType, retired } from "../states.ts";

const detailOf = ({ typeName, project, gigabytes }: KeptSeen) =>
  `${typeName} in ${project}${gigabytes === undefined ? "" : `, ${gigabytes} GB`}`;

export function Kept(props: { resources: readonly KeptSeen[]; saysWhere?: true }) {
  const { projects } = useAtrium();
  const targetOf = ({ project, name }: KeptSeen) =>
    projects().projects.some((one) => one.name === project)
      ? { href: hrefs.resource(project, name) }
      : {};
  return (
    <Rows>
      <For each={props.resources}>
        {(resource) => (
          <Row
            title={resource.name}
            detail={detailOf(resource)}
            icon={iconOfType(resource.type)}
            status={resource.retired ? retired : undefined}
            end={props.saysWhere ? resource.runs.name : undefined}
            {...targetOf(resource)}
          />
        )}
      </For>
    </Rows>
  );
}
