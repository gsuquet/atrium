import type { FaultSeen, Me, ProjectSeen } from "@atrium/core";
import { For, Show } from "solid-js";
import { Row, Rows } from "../components/Row.tsx";
import type { Status } from "../components/StatusMark.tsx";
import { hrefs } from "../router.ts";
import { Section } from "../shell/Page.tsx";
import { retired } from "../states.ts";
import { count, euros, list } from "../words.ts";

const running = (things: readonly { retired?: unknown }[]) =>
  things.filter((thing) => !thing.retired).length;

function holds({ components, resources }: ProjectSeen) {
  const parts = [
    { amount: running(components), one: "component" },
    { amount: running(resources), one: "resource" },
  ].filter(({ amount }) => amount > 0);
  return parts.length > 0 ? list(parts.map(({ amount, one }) => count(amount, one))) : "Empty";
}

function detailOf(project: ProjectSeen) {
  if (project.retired) return `Retired by ${project.retired.by}`;
  const detail = `${holds(project)}, ${euros(project.cost)} a month`;
  return project.may === "look" ? `${detail}. You may only look` : detail;
}

function statusOf(project: ProjectSeen, faults: readonly FaultSeen[]): Status | undefined {
  if (project.retired) return retired;
  return faults.some((fault) => fault.project === project.name)
    ? { state: "slow", word: "Mistake" }
    : undefined;
}

const rank = ({ retired: gone, may }: ProjectSeen) => (gone ? 2 : Number(may === "look"));

const spent = ({ cost, limits }: Me) =>
  cost === undefined || !limits
    ? undefined
    : `You use ${euros(cost)} of your ${euros(limits.cost)} a month`;

export function YourProjects(props: {
  me: Me;
  projects: readonly ProjectSeen[];
  faults: readonly FaultSeen[];
}) {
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
                detail={detailOf(project())}
                status={statusOf(project(), props.faults)}
                href={hrefs.project(project().name)}
              />
            )}
          </For>
        </Rows>
      </Show>
    </Section>
  );
}
