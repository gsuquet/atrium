import type { Me, ProjectSeen } from "@atrium/core";
import { For, Show } from "solid-js";
import { Row, Rows } from "../components/Row.tsx";
import type { Status } from "../components/StatusMark.tsx";
import { hrefs } from "../router.ts";
import { Section } from "../shell/Page.tsx";
import { mistake, retired } from "../states.ts";
import { costs, holds } from "../things.ts";
import { by, euros, lower } from "../words.ts";

function detailOf(project: ProjectSeen, me: string) {
  if (project.retired) return `Retired by ${by(project.retired.by, me)}`;
  const detail = `${holds(project)}, ${lower(costs(project))}`;
  return project.may === "look" ? `${detail}. You may only look` : detail;
}

function statusOf(project: ProjectSeen): Status | undefined {
  if (project.retired) return retired;
  return project.partlyRead ? mistake : undefined;
}

const rank = ({ retired: gone, may }: ProjectSeen) => (gone ? 2 : Number(may === "look"));

const spent = ({ cost, limits }: Me) =>
  cost === undefined || !limits
    ? undefined
    : `You use ${euros(cost)} of your ${euros(limits.cost)} a month`;

export function YourProjects(props: { me: Me; projects: readonly ProjectSeen[] }) {
  const sorted = () => [...props.projects].sort((one, other) => rank(one) - rank(other));
  return (
    <Section title="Your projects" detail={spent(props.me)}>
      <Show when={props.projects.length > 0} fallback={<p>You have no project yet.</p>}>
        <Rows>
          <For each={sorted()} keyed={({ name }) => name}>
            {(project) => (
              <Row
                icon="folder"
                title={project().name}
                detail={detailOf(project(), props.me.name)}
                status={statusOf(project())}
                href={hrefs.project(project().name)}
              />
            )}
          </For>
        </Rows>
      </Show>
    </Section>
  );
}
