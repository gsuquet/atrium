import type { ProjectSeen } from "@atrium/core";
import { createMemo, Match, Switch } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { Tabs } from "../components/Tabs.tsx";
import { Changes } from "../project/Changes.tsx";
import { Components } from "../project/Components.tsx";
import { Cost } from "../project/Cost.tsx";
import { OneProject } from "../project/OneProject.tsx";
import { Overview } from "../project/Overview.tsx";
import { stateOf, stoppedIn } from "../project/state.ts";
import { go, hrefs, type ProjectTab } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Page } from "../shell/Page.tsx";
import { waitingIn } from "../states.ts";
import { tabTitle } from "../words.ts";

const tabs = ["Overview", "Components", "Cost", "Changes"] as const;
type Tab = (typeof tabs)[number];

const addresses: Record<Tab, ProjectTab | undefined> = {
  Overview: undefined,
  Components: "components",
  Cost: "cost",
  Changes: "changes",
};

const tabAt = (address?: string): Tab =>
  tabs.find((tab) => addresses[tab] === address) ?? "Overview";

const hasStoppedPreview = (project: ProjectSeen) =>
  waitingIn([project]).some(({ preview }) => preview.state === "stopped");

function Found(props: { project: ProjectSeen; tab?: string }) {
  const atrium = useAtrium();
  const name = () => props.project.name;
  const state = createMemo(() => stateOf(atrium, props.project));
  const looks = createMemo<Partial<Record<Tab, boolean>>>(() => ({
    Components: props.project.partlyRead,
    Changes: stoppedIn(atrium, props.project).length > 0 || hasStoppedPreview(props.project),
  }));
  return (
    <Page
      title={name()}
      tabTitle={tabTitle(tabAt(props.tab), name())}
      back={{ label: "Projects", href: hrefs.projects() }}
      end={
        <TextButton icon="sliders-horizontal" href={hrefs.settings(name())}>
          Settings
        </TextButton>
      }
      icon="folder"
      status={state().status}
      lead={`${state().detail}.`}
    >
      <Tabs
        label={`What to see of ${name()}`}
        tabs={tabs.map((tab) => ({ name: tab, needsALook: looks()[tab] ?? false }))}
        chosen={tabAt(props.tab)}
        onChoose={(tab) => go(hrefs.project(name(), addresses[tab]), { stay: true })}
      >
        <Switch fallback={<Overview project={props.project} />}>
          <Match when={props.tab === "components"}>
            <Components project={props.project} />
          </Match>
          <Match when={props.tab === "cost"}>
            <Cost project={props.project} />
          </Match>
          <Match when={props.tab === "changes"}>
            <Changes project={props.project} />
          </Match>
        </Switch>
      </Tabs>
    </Page>
  );
}

export function Project(props: PageProps) {
  return (
    <OneProject name={props.params.project ?? ""}>
      {(project) => <Found project={project()} tab={props.tab} />}
    </OneProject>
  );
}
