import { called, type Me, type ProjectSeen } from "@atrium/core";
import { Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Facts } from "../components/Facts.tsx";
import { Column, Columns, Section } from "../shell/Page.tsx";
import { costs, isCounted, isGone, partsOf } from "../things.ts";
import { aMonth, euros } from "../words.ts";
import "./Cost.css";

const covers = "The limit covers all your projects.";

function counted({ cost, limits }: Me) {
  if (cost === undefined) {
    return {
      title: "Not known now",
      text: "What your projects cost cannot be counted, because a file has a mistake.",
    };
  }
  if (!limits) return { title: aMonth(cost), text: "You have no limit." };
  const left = limits.cost - cost;
  return {
    title: `${euros(cost)} of ${euros(limits.cost)}`,
    left: left < 0 ? `${euros(-left)} too much` : `${euros(left)} left`,
    percent: limits.cost > 0 ? Math.min((cost / limits.cost) * 100, 100) : 100,
    text: covers,
  };
}

function MyLimit() {
  const { me } = useAtrium();
  const now = () => counted(me());
  return (
    <Section title="All your projects, each month">
      <div class="spent">
        <div>
          <strong>{now().title}</strong>
          <small>{now().left}</small>
        </div>
        <Show when={now().percent !== undefined}>
          <div class="bar" aria-hidden="true">
            <span style={{ width: `${now().percent}%` }} />
          </div>
        </Show>
        <small>{now().text}</small>
      </div>
    </Section>
  );
}

const goesTo = (project: ProjectSeen) =>
  partsOf(project)
    .filter(isCounted)
    .toSorted((one, other) => other.cost - one.cost)
    .map((part) => ({
      name: part.name,
      value: `${euros(part.cost)}${isGone(project) || isGone(part) ? ", until its data is deleted" : ""}`,
    }));

const keepsPaid = ({ resources }: ProjectSeen) =>
  resources.some(
    ({ type, counts, cost }) =>
      counts && cost > 0 && (type === "database" || type === "file-storage"),
  );

const only = "only the storage it keeps still counts in";

function countsIn(project: ProjectSeen) {
  if (!project.retired) return "It counts in the costs of";
  return keepsPaid(project)
    ? `It is retired in Git, so ${only} the costs of`
    : "It is retired in Git, so it does not count in the costs of";
}

export function Cost(props: { project: ProjectSeen }) {
  const { me } = useAtrium();
  return (
    <Columns>
      <Column>
        <Section title="This project, each month">
          <div class="spent">
            <div>
              <strong>{costs(props.project)}</strong>
            </div>
            <Show when={props.project.partlyRead}>
              <small>Not everything of this project could be read, so it can cost more.</small>
            </Show>
            <small>
              Counted from the price of each component and resource, without the size of what it
              keeps.
            </small>
          </div>
        </Section>
        <Show
          when={props.project.owner === me().name}
          fallback={
            <p>
              {countsIn(props.project)} {called(props.project.owner)}.
            </p>
          }
        >
          <MyLimit />
          <Show when={props.project.retired && props.project.cost > 0}>
            <p>
              {props.project.name} is retired in Git, so{" "}
              {keepsPaid(props.project)
                ? `${only} your limit.`
                : "it does not count in your limit any more."}
            </p>
          </Show>
        </Show>
      </Column>
      <Column>
        <Section title="What it goes to">
          <Show
            when={goesTo(props.project).length > 0}
            fallback={
              <p>
                {props.project.partlyRead
                  ? "Nothing that could be read runs in it."
                  : "Nothing runs in it, so it costs nothing."}
              </p>
            }
          >
            <Facts facts={goesTo(props.project)} />
          </Show>
        </Section>
      </Column>
    </Columns>
  );
}
