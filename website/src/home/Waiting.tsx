import type { ProjectSeen } from "@atrium/core";
import { Show } from "solid-js";
import type { RowContent } from "../components/Row.tsx";
import { WaitingChanges } from "../components/WaitingChanges.tsx";
import { hrefs } from "../router.ts";
import { Section } from "../shell/Page.tsx";
import { iconOfType, statusOfPreview, type Waiting, waitingIn } from "../states.ts";
import { list } from "../words.ts";

const states = ["stopped", "ready", "checking"] as const;

const inWords = (waiting: readonly Waiting[]) =>
  states
    .map((state) => ({
      state,
      amount: waiting.filter(({ preview }) => preview.state === state).length,
    }))
    .filter(({ amount }) => amount > 0)
    .map(({ state, amount }) => `${amount} ${state}`)
    .join(", ");

const rowOf = ({ project, component, preview }: Waiting): RowContent => ({
  icon: iconOfType(component.type),
  title: preview.name,
  detail: `${component.name}, in ${project}`,
  status: statusOfPreview(preview),
  href: hrefs.component(project, component.name, "versions"),
});

const unknownIn = (projects: readonly ProjectSeen[]) =>
  projects.flatMap(({ components }) =>
    components.filter(({ versions }) => versions === "unknown").map(({ name }) => name),
  );

export function WaitingInProjects(props: { projects: readonly ProjectSeen[] }) {
  const waiting = () => waitingIn(props.projects);
  const unknown = () => unknownIn(props.projects);
  return (
    <Section title="Waiting changes" detail={inWords(waiting())}>
      <Show when={unknown().length > 0}>
        <p>Atrium cannot read the versions of {list(unknown())} now.</p>
      </Show>
      <Show when={waiting().length > 0 || unknown().length === 0}>
        <WaitingChanges
          changes={waiting().map(rowOf)}
          total={waiting().length}
          allHref={hrefs.activity()}
        />
      </Show>
    </Section>
  );
}
