import { createMemo, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { FirstProject } from "../components/FirstProject.tsx";
import { WaitingSection } from "../components/WaitingSection.tsx";
import { DoSomething } from "../home/DoSomething.tsx";
import { FirstThing, OtherThings } from "../home/Things.tsx";
import { thingsToLookAt } from "../home/things.ts";
import { YourProjects } from "../home/YourProjects.tsx";
import { hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Column, Columns, Page } from "../shell/Page.tsx";
import { waitingIn } from "../states.ts";
import { count, upper } from "../words.ts";

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return "Good morning";
  return hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
}

function toLookAt(amount: number, stopped: number) {
  if (amount === 0) {
    return stopped === 0
      ? "Nothing needs you"
      : `${count(stopped, "waiting change is", "waiting changes are")} stopped`;
  }
  return amount === 1 ? "One thing to look at" : `${amount} things to look at, this one first`;
}

export function Home(_props: PageProps) {
  const { me, projects, paths, changes, notices } = useAtrium();
  const things = createMemo(() => thingsToLookAt(notices().lines, projects().faults, changes()));
  const stopped = () =>
    waitingIn(projects().projects).filter(({ preview }) => preview.state === "stopped").length;
  const isFirstVisit = () => projects().projects.length + things().length + changes().length === 0;
  const name = () => upper(me().name);
  return (
    <Page
      title={
        isFirstVisit() ? `Welcome, ${name()}` : `${greeting(new Date().getHours())}, ${name()}`
      }
      lead={isFirstVisit() ? "Your first visit" : toLookAt(things().length, stopped())}
    >
      <Show
        when={!isFirstVisit()}
        fallback={
          <Columns>
            <Column>
              <FirstProject title="Start with a project" limits={me().limits} />
            </Column>
          </Columns>
        }
      >
        <Columns>
          <Column>
            <Show when={things()[0]}>{(thing) => <FirstThing thing={thing()} />}</Show>
            <Show when={things().length > 1}>
              <OtherThings things={things().slice(1)} />
            </Show>
            <YourProjects me={me()} projects={projects().projects} />
          </Column>
          <Column>
            <WaitingSection
              title="Waiting changes"
              projects={projects().projects}
              allHref={hrefs.activity()}
            />
            <DoSomething paths={paths()} />
          </Column>
        </Columns>
      </Show>
    </Page>
  );
}
