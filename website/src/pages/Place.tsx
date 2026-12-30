import type { ProjectSeen } from "@atrium/core";
import { createMemo, For, Show } from "solid-js";
import { api } from "../api.ts";
import { useAtrium } from "../atrium.ts";
import { Facts } from "../components/Facts.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Column, Columns, Page, Section } from "../shell/Page.tsx";
import { NothingHere } from "../shell/Problem.tsx";
import { iconOfPlace } from "../states.ts";
import { isThere, partsOf } from "../things.ts";
import { euros } from "../words.ts";
import { whereItIs } from "./platformWords.ts";

const partsIn = (project: ProjectSeen, place: string) =>
  partsOf(project).filter((part) => part.runs.id === place && isThere(part));

export function Place(props: PageProps) {
  const { projects } = useAtrium();
  const platform = createMemo(() => api.platform());
  const place = () => platform().places.find(({ id }) => id === props.params.id);
  const running = () =>
    projects()
      .projects.filter(isThere)
      .map((project) => ({ project, parts: partsIn(project, props.params.id ?? "") }))
      .filter(({ parts }) => parts.length > 0);
  return (
    <Show when={place()} fallback={<NothingHere what="This place" />}>
      {(found) => (
        <Page
          title={found().name}
          back={{ label: "Platform", href: hrefs.platform() }}
          icon={iconOfPlace(found())}
          lead={whereItIs(found())}
        >
          <Columns>
            <Column>
              <Section title="What runs here" detail="Of all projects together.">
                <Facts
                  facts={[
                    { name: "Components", value: `${found().components}` },
                    { name: "Resources", value: `${found().resources}` },
                    { name: "Previews", value: found().previews ? "Yes" : "No" },
                    { name: "Backups", value: found().backups ? "Yes" : "No" },
                  ]}
                />
              </Section>
              <Section title="Projects" detail="Those that you may look at.">
                <Show
                  when={running().length > 0}
                  fallback={<p>No project that you may look at runs here.</p>}
                >
                  <Rows>
                    <For each={running()} keyed={({ project }) => project.name}>
                      {(one) => (
                        <Row
                          title={one().project.name}
                          detail={one()
                            .parts.map(({ name }) => name)
                            .join(", ")}
                          icon="folder"
                          href={hrefs.project(one().project.name)}
                        />
                      )}
                    </For>
                  </Rows>
                </Show>
              </Section>
            </Column>
            <Section title="What it offers" detail="The cost of one, each month.">
              <Show when={found().offers.length > 0} fallback={<p>It offers nothing yet.</p>}>
                <Facts
                  facts={found().offers.map(({ name, cost }) => ({
                    name,
                    value: `${euros(cost)} a month`,
                  }))}
                />
              </Show>
            </Section>
          </Columns>
        </Page>
      )}
    </Show>
  );
}
