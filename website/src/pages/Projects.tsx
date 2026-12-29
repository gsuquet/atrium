import type { ProjectSeen } from "@atrium/core";
import { createMemo, For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Button, TextButton } from "../components/Button.tsx";
import { Fold } from "../components/Fold.tsx";
import type { IconName } from "../components/icons.ts";
import { ProjectCard } from "../components/ProjectCard.tsx";
import { Parts } from "../project/Parts.tsx";
import { howLong, mayComeBack, wayBack } from "../project/Retired.tsx";
import { mistake, stateOf } from "../project/state.ts";
import { isKept } from "../project/words.ts";
import { hrefs } from "../router.ts";
import { Page, Section } from "../shell/Page.tsx";
import { count, euros, privacyWords } from "../words.ts";
import "./Projects.css";

const placeIcons: Record<string, IconName> = {
  cloudflare: "cloudflare",
  "google-cloud": "google-cloud",
};

const iconOfPlace = ({ id, home }: ProjectSeen["runs"]) =>
  placeIcons[id] ?? (home ? "house" : "cloud");

const contents = (components: number, resources: number) =>
  [
    components === 1 ? "component" : "components",
    ...(resources > 0 ? [`and ${count(resources, "resource")}`] : []),
  ].join(" ");

const numbersOf = ({ components, resources, cost, runs, privacy }: ProjectSeen) => [
  {
    icon: "package" as const,
    value: `${components.filter(isKept).length}`,
    detail: contents(components.filter(isKept).length, resources.filter(isKept).length),
  },
  { icon: "wallet" as const, value: euros(cost), detail: "a month" },
  { icon: iconOfPlace(runs), value: runs.name, detail: privacyWords[privacy] },
];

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

function None(props: { before: boolean }) {
  return (
    <Section title={props.before ? "You have no project now" : "You have no project yet"}>
      <p>
        A project holds everything about one subject, such as a shop, your home or a blog. You
        answer a few questions, and Atrium finds where it runs.
      </p>
      <div>
        <Button href={startIt}>Start a project</Button>
      </div>
    </Section>
  );
}

function RetiredProjects(props: { projects: readonly ProjectSeen[] }) {
  return (
    <Fold title={`Retired (${props.projects.length})`}>
      <ul class="retired-projects">
        <For each={props.projects} keyed={({ name }) => name}>
          {(project) => (
            <li>
              <div>
                <a href={hrefs.project(project().name)}>{project().name}</a>
                <small>{howLong(project())}</small>
              </div>
              <Show when={mayComeBack(project())}>
                <TextButton icon="refresh-cw" href={wayBack(project().name)}>
                  Bring {project().name} back
                </TextButton>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </Fold>
  );
}

export function Projects() {
  const { projects } = useAtrium();
  const kept = () => projects().projects.filter(isKept);
  const retired = () => projects().projects.filter((project) => !isKept(project));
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
        fallback={<None before={retired().length > 0} />}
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
