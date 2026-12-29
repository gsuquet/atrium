import type { ComponentSeen, ProjectSeen } from "@atrium/core";
import { For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { hrefs } from "../router.ts";
import { Column, Columns, Section } from "../shell/Page.tsx";
import { audienceWords } from "../words.ts";
import { PartRow } from "./PartRow.tsx";
import { mayChange, placedPart, usersOf } from "./things.ts";

export function Connections(props: { project: ProjectSeen; thing: ComponentSeen }) {
  const { projects } = useAtrium();
  const endpoints = () => props.project.endpoints.filter(({ to }) => to === props.thing.name);
  const users = () => usersOf(projects().projects, props.thing.name);
  const answers = () => props.thing.type === "web-app" || props.thing.type === "service";
  const adds = { path: "resource", icon: "database", text: "Add a resource" } as const;
  return (
    <Columns>
      <Column>
        <Section
          title="What it uses"
          end={
            <Show when={mayChange(props)}>
              <TextButton
                icon={adds.icon}
                href={hrefs.path({ path: adds.path, answers: { project: props.project.name } })}
              >
                {adds.text}
              </TextButton>
            </Show>
          }
        >
          <Show when={props.thing.uses.length > 0} fallback={<p>It uses nothing else.</p>}>
            <Rows>
              <For each={props.thing.uses}>
                {(name) => (
                  <Show
                    when={placedPart(projects().projects, name)}
                    fallback={
                      <Row
                        icon="package"
                        title={name}
                        detail="Atrium cannot read it"
                        href={hrefs.resource(props.project.name, name)}
                      />
                    }
                  >
                    {(placed) => <PartRow placed={placed()} from={props.project.name} />}
                  </Show>
                )}
              </For>
            </Rows>
          </Show>
        </Section>
      </Column>
      <Column>
        <Section
          title="What leads to it"
          end={
            <Show when={mayChange(props) && answers()}>
              <TextButton
                icon="globe"
                href={hrefs.path({ path: "endpoint", answers: { what: props.thing.name } })}
              >
                Open an endpoint
              </TextButton>
            </Show>
          }
        >
          <Show
            when={endpoints().length + users().length > 0}
            fallback={<p>No address leads to it, and no component you can see uses it.</p>}
          >
            <Rows>
              <For each={endpoints()} keyed={({ address }) => address}>
                {(endpoint) => (
                  <Row
                    icon="globe"
                    title={endpoint().address}
                    detail={`${audienceWords(endpoint().openTo, props.project.owner)} can open it`}
                    status={
                      endpoint().openTo === "nobody"
                        ? { state: "not-yet", word: "Closed" }
                        : undefined
                    }
                    href={hrefs.endpoint(props.project.name, endpoint().address)}
                  />
                )}
              </For>
              <For each={users()} keyed={({ thing }) => thing.name}>
                {(placed) => <PartRow placed={placed()} from={props.project.name} />}
              </For>
            </Rows>
          </Show>
        </Section>
      </Column>
    </Columns>
  );
}
