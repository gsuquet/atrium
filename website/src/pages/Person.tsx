import { createMemo, For, Show } from "solid-js";
import { api } from "../api.ts";
import { useAtrium } from "../atrium.ts";
import { Facts } from "../components/Facts.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Column, Columns, Page, Section } from "../shell/Page.tsx";
import { NothingHere } from "../shell/Problem.tsx";
import { retired } from "../states.ts";
import { count, euros } from "../words.ts";
import { whatTheyDo } from "./platformWords.ts";

export function Person(props: PageProps) {
  const { projects } = useAtrium();
  const platform = createMemo(() => api.platform());
  const person = () => platform().people.find(({ name }) => name === props.params.name);
  const theirs = () => projects().projects.filter(({ owner }) => owner === props.params.name);
  return (
    <Show when={person()} fallback={<NothingHere what="This person" />}>
      {(found) => (
        <Page
          title={found().name}
          back={{ label: "Access", href: hrefs.platform("access") }}
          icon="user"
          lead={whatTheyDo(found())}
        >
          <Columns>
            <Column>
              <Section title="What they can use">
                <Show when={found().limits} fallback={<p>No limit.</p>}>
                  {(limits) => (
                    <Facts
                      facts={[
                        { name: "At most", value: count(limits().projects, "project") },
                        { name: "Cost", value: `${euros(limits().cost)} a month` },
                      ]}
                    />
                  )}
                </Show>
              </Section>
              <Section title="Access">
                <p>
                  It is written in people/{found().name}.yaml. To change the limits, or who runs the
                  platform, change that file in Git.
                </p>
              </Section>
            </Column>
            <Section title="Projects" detail="Those that you may look at.">
              <Show
                when={theirs().length > 0}
                fallback={<p>No project that you may look at is theirs.</p>}
              >
                <Rows>
                  <For each={theirs()} keyed={({ name }) => name}>
                    {(project) => (
                      <Row
                        title={project().name}
                        detail={`${count(project().components.length, "component")}, ${count(project().resources.length, "resource")}`}
                        icon="folder"
                        status={project().retired ? retired : undefined}
                        href={hrefs.project(project().name)}
                      />
                    )}
                  </For>
                </Rows>
              </Show>
            </Section>
          </Columns>
        </Page>
      )}
    </Show>
  );
}
