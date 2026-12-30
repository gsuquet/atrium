import type { ComponentSeen, ProjectSeen } from "@atrium/core";
import { createMemo, Match, Switch } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Tabs } from "../components/Tabs.tsx";
import { Changes } from "../part/Changes.tsx";
import { Connections } from "../part/Connections.tsx";
import { OnePart } from "../part/OnePart.tsx";
import { Overview } from "../part/Overview.tsx";
import { Versions } from "../part/Versions.tsx";
import { go, hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Page } from "../shell/Page.tsx";
import { changesOf, iconOfType, statusOfThing } from "../states.ts";
import { onPlace, tabTitle } from "../words.ts";

const tabs = {
  Overview: undefined,
  Versions: "versions",
  Connections: "connections",
  Changes: "changes",
} as const;

type Tab = keyof typeof tabs;

const names = Object.keys(tabs) as Tab[];

const isStopped = ({ versions }: ComponentSeen) =>
  typeof versions === "object" && versions.previews.some(({ state }) => state === "stopped");

function Found(props: { project: ProjectSeen; thing: ComponentSeen; tab?: string }) {
  const { changes: runs } = useAtrium();
  const changes = createMemo(() => changesOf(runs(), props.thing.name));
  const chosen = () => names.find((name) => tabs[name] === props.tab) ?? "Overview";
  const choose = (name: Tab) =>
    go(hrefs.component(props.project.name, props.thing.name, tabs[name]), { stay: true });
  return (
    <Page
      title={props.thing.name}
      tabTitle={tabTitle(chosen(), props.thing.name)}
      back={{ label: props.project.name, href: hrefs.project(props.project.name) }}
      icon={iconOfType(props.thing.type)}
      status={statusOfThing(runs(), props.project, props.thing)}
      lead={`${props.thing.typeName} in ${props.project.name}, ${onPlace(props.thing.runs)}`}
    >
      <Tabs
        label={`About ${props.thing.name}`}
        tabs={names.map((name) => ({
          name,
          needsALook: name === "Versions" && isStopped(props.thing),
        }))}
        chosen={chosen()}
        onChoose={choose}
      >
        <Switch
          fallback={<Overview project={props.project} thing={props.thing} changes={changes()} />}
        >
          <Match when={chosen() === "Versions"}>
            <Versions project={props.project} thing={props.thing} />
          </Match>
          <Match when={chosen() === "Connections"}>
            <Connections project={props.project} thing={props.thing} />
          </Match>
          <Match when={chosen() === "Changes"}>
            <Changes name={props.thing.name} changes={changes()} />
          </Match>
        </Switch>
      </Tabs>
    </Page>
  );
}

export function ComponentPage(props: PageProps) {
  return (
    <OnePart
      project={props.params.project}
      kind="components"
      name={props.params.name}
      find={({ components }) => components.find(({ name }) => name === props.params.name)}
    >
      {(one) => <Found project={one().project} thing={one().thing} tab={props.tab} />}
    </OnePart>
  );
}
