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
import { isThere } from "../things.ts";
import { Kept } from "./Kept.tsx";
import { offerInWords, retiredIn, whereItIs } from "./platformWords.ts";

const partsIn = (project: ProjectSeen, place: string) =>
  project.components.filter((component) => component.runs.id === place && isThere(component));

export function Place(props: PageProps) {
  const { projects } = useAtrium();
  const platform = createMemo(() => api.platform());
  const place = () => platform().places.find(({ id }) => id === props.params.id);
  const kept = () => platform().resources.filter(({ runs }) => runs.id === props.params.id);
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
                    ...(retiredIn(platform(), found()) > 0
                      ? [
                          {
                            name: "Retired resources",
                            value: `${retiredIn(platform(), found())}`,
                          },
                        ]
                      : []),
                    { name: "Previews", value: found().previews ? "Yes" : "No" },
                    { name: "Backups", value: found().backups ? "Yes" : "No" },
                  ]}
                />
              </Section>
              <Section
                title="What it keeps"
                detail="Of all projects, also those you may not look at."
              >
                <Show when={kept().length > 0} fallback={<p>It keeps nothing yet.</p>}>
                  <Kept resources={kept()} />
                </Show>
              </Section>
              <Section title="Projects with a component here" detail="Those that you may look at.">
                <Show
                  when={running().length > 0}
                  fallback={<p>No component that you may look at runs here.</p>}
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
                  facts={found().offers.map((offer) => ({
                    name: offer.name,
                    value: offerInWords(offer),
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
