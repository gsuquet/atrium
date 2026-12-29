import type { ProjectSeen, ResourceSeen } from "@atrium/core";
import { createMemo, For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { ChangeRows } from "../components/ChangeRows.tsx";
import { Facts } from "../components/Facts.tsx";
import { Rows } from "../components/Row.tsx";
import { Details } from "../part/Details.tsx";
import { NotFound } from "../part/NotFound.tsx";
import { Now } from "../part/Now.tsx";
import { PartRow } from "../part/PartRow.tsx";
import { mayChange, otherThanCurrent, usersOf } from "../part/things.ts";
import { RetiredCard } from "../project/Retired.tsx";
import { hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Column, Columns, Page, Section } from "../shell/Page.tsx";
import { changesOf, iconOfType, statusOfThing } from "../states.ts";
import { isGone } from "../things.ts";
import { aMonth } from "../words.ts";

function backupOf({ type, backups }: ResourceSeen): string {
  if (type === "queue") return "None. What waits in it can be lost";
  if (type === "cache") return "None. It can be lost";
  return backups ? "Every night" : "No backup yet";
}

const factsOf = (resource: ResourceSeen) => [
  ...(resource.gigabytes === undefined
    ? []
    : [{ name: "Size", value: `${resource.gigabytes} GB` }]),
  ...(resource.speaks === undefined
    ? []
    : [{ name: "Your code must speak", value: resource.speaks }]),
  { name: "Backup", value: backupOf(resource) },
  { name: "Cost", value: aMonth(resource.cost) },
];

const canConnect = (project: ProjectSeen, { name }: ResourceSeen) =>
  project.components.some(({ uses, retired }) => !retired && !uses.includes(name));

function Found(props: { project: ProjectSeen; thing: ResourceSeen }) {
  const { changes: runs } = useAtrium();
  const changes = createMemo(() => changesOf(runs(), props.thing.name));
  const users = () => usersOf(props.project, props.thing.name);
  const gone = () => isGone(props.project) || isGone(props.thing);
  const connect = () =>
    hrefs.path({
      path: "resource",
      answers: { project: props.project.name, what: props.thing.type, how: props.thing.name },
    });
  return (
    <Page
      title={props.thing.name}
      back={{ label: props.project.name, href: hrefs.project(props.project.name) }}
      icon={iconOfType(props.thing.type)}
      status={statusOfThing(runs(), props.project, props.thing)}
      lead={`${props.thing.typeName} in ${props.project.name}`}
    >
      <Columns>
        <Column>
          <RetiredCard project={props.project} part={props.thing} />
          <Now changes={changes()} />
          <Show when={!gone()}>
            <Section
              title="What you have"
              end={
                <TextButton href={hrefs.project(props.project.name, "cost")}>
                  All costs of {props.project.name}
                </TextButton>
              }
            >
              <Facts facts={factsOf(props.thing)} />
            </Section>
          </Show>
          <Section
            title="Used by"
            end={
              <Show when={mayChange(props) && canConnect(props.project, props.thing)}>
                <TextButton icon="waypoints" href={connect()}>
                  Connect a component
                </TextButton>
              </Show>
            }
          >
            <Show
              when={users().length > 0}
              fallback={
                <p>
                  {props.project.partlyRead
                    ? "No component that could be read uses it."
                    : "No component uses it."}
                </p>
              }
            >
              <Rows>
                <For each={users()} keyed={({ thing }) => thing.name}>
                  {(placed) => <PartRow placed={placed()} />}
                </For>
              </Rows>
            </Show>
          </Section>
        </Column>
        <Column>
          <Show when={otherThanCurrent(changes()).length > 0}>
            <Section title="Changes">
              <ChangeRows changes={otherThanCurrent(changes())} />
            </Section>
          </Show>
          <Details
            path={props.thing.path}
            retire={mayChange(props) ? props.thing.name : undefined}
          />
        </Column>
      </Columns>
    </Page>
  );
}

export function Resource(props: PageProps) {
  const { projects } = useAtrium();
  const found = createMemo(() => {
    const project = projects().projects.find(({ name }) => name === props.params.project);
    const thing = project?.resources.find(({ name }) => name === props.params.name);
    return project && thing && { project, thing };
  });
  return (
    <Show
      when={found()}
      fallback={
        <NotFound
          project={props.params.project ?? ""}
          kind="resources"
          name={props.params.name ?? ""}
        />
      }
    >
      {(one) => <Found project={one().project} thing={one().thing} />}
    </Show>
  );
}
