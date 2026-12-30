import { called, groupIn, type Me, type ProjectSeen } from "@atrium/core";
import { For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Row, Rows } from "../components/Row.tsx";
import { stateOf } from "../project/state.ts";
import { hrefs } from "../router.ts";
import { Section } from "../shell/Page.tsx";
import { costs, holds, isGone } from "../things.ts";
import { by, euros, lower } from "../words.ts";

function detailOf(project: ProjectSeen, me: string) {
  if (project.retired && isGone(project)) return `Retired by ${by(project.retired.by, me)}`;
  const whose = groupIn(project.owner) === undefined ? "" : `, for ${called(project.owner)}`;
  const detail = `${holds(project)}, ${lower(costs(project))}${whose}`;
  return project.may === "look" ? `${detail}. You may only look` : detail;
}

const rank = (project: ProjectSeen) => (isGone(project) ? 2 : Number(project.may === "look"));

const spent = ({ cost, limits }: Me) =>
  cost === undefined || !limits
    ? undefined
    : `You use ${euros(cost)} of your ${euros(limits.cost)} a month`;

export function YourProjects(props: { me: Me; projects: readonly ProjectSeen[] }) {
  const atrium = useAtrium();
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
                status={stateOf(atrium, project()).status}
                href={hrefs.project(project().name)}
              />
            )}
          </For>
        </Rows>
      </Show>
    </Section>
  );
}
