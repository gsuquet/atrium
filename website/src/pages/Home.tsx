import type { Run } from "@atrium/core";
import { createMemo, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { ChangeRows } from "../components/ChangeRows.tsx";
import { FirstProject } from "../components/FirstProject.tsx";
import { WaitingSection } from "../components/WaitingSection.tsx";
import { DoSomething } from "../home/DoSomething.tsx";
import { FirstThing, OtherThings } from "../home/Things.tsx";
import { thingsToLookAt } from "../home/things.ts";
import { YourProjects } from "../home/YourProjects.tsx";
import { hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Column, Columns, Page, Section } from "../shell/Page.tsx";
import { isMoving, isStanding, waitingIn } from "../states.ts";
import { count, upper } from "../words.ts";

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return "Good morning";
  return hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
}

interface ToTell {
  things: number;
  yours: readonly Run[];
  stopped: number;
}

function toLookAt({ things, yours, stopped }: ToTell) {
  if (things > 0) {
    return things === 1 ? "One thing to look at" : `${things} things to look at, this one first`;
  }
  const notDone = yours.filter(isStanding).length;
  if (notDone > 0) return `${count(notDone, "change")} of yours stopped`;
  if (stopped > 0) return `${count(stopped, "waiting change is", "waiting changes are")} stopped`;
  if (yours.length === 0) return "Nothing needs you";
  return `${count(yours.length, "change of yours is", "changes of yours are")} on the way`;
}

export function Home(_props: PageProps) {
  const { me, projects, paths, changes, notices } = useAtrium();
  const things = createMemo(() => thingsToLookAt(notices().lines, projects().faults, changes()));
  const yours = createMemo(() =>
    changes()
      .filter((run) => run.by === me().name && (isMoving(run) || isStanding(run)))
      .filter(({ id }) => !things().some(({ run }) => run?.id === id)),
  );
  const stopped = () =>
    waitingIn(projects().projects).filter(({ preview }) => preview.state === "stopped").length;
  const isFirstVisit = () => projects().projects.length + things().length + changes().length === 0;
  const name = () => upper(me().name);
  const lead = () => toLookAt({ things: things().length, yours: yours(), stopped: stopped() });
  return (
    <Page
      title={
        isFirstVisit() ? `Welcome, ${name()}` : `${greeting(new Date().getHours())}, ${name()}`
      }
      lead={isFirstVisit() ? "Your first visit" : lead()}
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
            <Show when={yours().length > 0}>
              <Section title="Your changes">
                <ChangeRows changes={yours()} />
              </Section>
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
