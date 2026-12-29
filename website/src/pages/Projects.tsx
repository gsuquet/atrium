import type { ProjectSeen } from "@atrium/core";
import { createMemo, For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Button, TextButton } from "../components/Button.tsx";
import { FirstProject } from "../components/FirstProject.tsx";
import { Fold } from "../components/Fold.tsx";
import { ProjectCard } from "../components/ProjectCard.tsx";
import { Parts } from "../project/Parts.tsx";
import { goneOf, howLong, mayComeBack, wayBack } from "../project/Retired.tsx";
import { stateOf } from "../project/state.ts";
import { hrefs } from "../router.ts";
import { Page, Section } from "../shell/Page.tsx";
import { iconOfPlace, mistake } from "../states.ts";
import { isGone, isThere, stillKept } from "../things.ts";
import { count, euros, list, privacyNames } from "../words.ts";
import "./Projects.css";

function besides(resources: ProjectSeen["resources"]) {
  const there = resources.filter(isThere).length;
  const kept = stillKept(resources);
  return [
    ...(there > 0 ? [count(there, "resource")] : []),
    ...(kept > 0 ? [count(kept, "retired resource")] : []),
  ];
}

const numbersOf = ({ components, resources, cost, runs, privacy, partlyRead }: ProjectSeen) => {
  const running = components.filter(isThere).length;
  return [
    {
      icon: "package" as const,
      value: `${running}`,
      detail: list([running === 1 ? "component" : "components", ...besides(resources)]),
    },
    {
      icon: "wallet" as const,
      value: euros(cost),
      detail: partlyRead ? "a month or more" : "a month",
    },
    { icon: iconOfPlace(runs), value: runs.name, detail: privacyNames[privacy] },
  ];
};

function Cards(props: { projects: readonly ProjectSeen[] }) {
  const atrium = useAtrium();
  return (
    <ul class="project-cards">
      <For each={props.projects} keyed={({ name }) => name}>
        {(project) => {
          const state = createMemo(() => stateOf(atrium, project()));
          return (
            <li>
              <ProjectCard
                name={project().name}
                href={hrefs.project(project().name)}
                icon="folder"
                detail={state().detail}
                status={state().status}
                numbers={numbersOf(project())}
              />
            </li>
          );
        }}
      </For>
    </ul>
  );
}

const startIt = hrefs.path({ path: "project" });

function RetiredProjects(props: { projects: readonly ProjectSeen[] }) {
  return (
    <Fold title={`Retired (${props.projects.length})`}>
      <ul class="retired-projects">
        <For each={props.projects} keyed={({ name }) => name}>
          {(project) => (
            <li>
              <div>
                <a href={hrefs.project(project().name)}>{project().name}</a>
                <Show when={goneOf(project())}>{(gone) => <small>{howLong(gone())}</small>}</Show>
              </div>
              <Show when={[goneOf(project())].find((gone) => gone && mayComeBack(gone))}>
                {(gone) => (
                  <TextButton icon="refresh-cw" href={wayBack(gone())}>
                    Bring {project().name} back
                  </TextButton>
                )}
              </Show>
            </li>
          )}
        </For>
      </ul>
    </Fold>
  );
}

export function Projects() {
  const { me, projects } = useAtrium();
  const kept = () => projects().projects.filter(isThere);
  const retired = () => projects().projects.filter(isGone);
  const unread = createMemo(() => {
    const { projects: all, faults } = projects();
    const hidden = faults.flatMap(({ project, path, text }) =>
      project && !all.some(({ name }) => name === project) ? [{ project, path, text }] : [],
    );
    return hidden
      .filter(({ project }, at) => hidden.findIndex((one) => one.project === project) === at)
      .map(({ project, path, text }) => ({
        name: project,
        href: hrefs.project(project),
        icon: "folder" as const,
        detail: `${path}: ${text}`,
        status: mistake,
        facts: [],
      }));
  });
  return (
    <Page title="Projects">
      <Show
        when={kept().length + unread().length > 0}
        fallback={
          <FirstProject
            title={retired().length > 0 ? "You have no project now" : "You have no project yet"}
            me={me()}
          />
        }
      >
        <Show when={kept().length > 0}>
          <Cards projects={kept()} />
        </Show>
        <Show when={unread().length > 0}>
          <Section title="Atrium cannot read">
            <Parts parts={unread()} />
          </Section>
        </Show>
        <div>
          <Button kind="quiet" href={startIt}>
            Start a project
          </Button>
        </div>
      </Show>
      <Show when={retired().length > 0}>
        <RetiredProjects projects={retired()} />
      </Show>
    </Page>
  );
}
