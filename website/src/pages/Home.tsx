import { createMemo, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { DoSomething } from "../home/DoSomething.tsx";
import { FirstVisit } from "../home/FirstVisit.tsx";
import { FirstThing, OtherThings } from "../home/Things.tsx";
import { thingsToLookAt } from "../home/things.ts";
import { WaitingInProjects } from "../home/Waiting.tsx";
import { YourProjects } from "../home/YourProjects.tsx";
import type { PageProps } from "../routes.ts";
import { Column, Columns, Page } from "../shell/Page.tsx";

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return "Good morning";
  return hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
}

const withCapital = (name: string) => name.slice(0, 1).toUpperCase() + name.slice(1);

function toLookAt(amount: number) {
  if (amount === 0) return "Nothing needs you";
  return amount === 1 ? "One thing to look at" : `${amount} things to look at, this one first`;
}

export function Home(_props: PageProps) {
  const { me, projects, paths, changes, notices } = useAtrium();
  const things = createMemo(() => thingsToLookAt(notices().lines, projects().faults));
  const isFirstVisit = () => projects().projects.length + things().length + changes().length === 0;
  const name = () => withCapital(me().name);
  return (
    <Page
      title={
        isFirstVisit() ? `Welcome, ${name()}` : `${greeting(new Date().getHours())}, ${name()}`
      }
      lead={isFirstVisit() ? "Your first visit" : toLookAt(things().length)}
    >
      <Show when={!isFirstVisit()} fallback={<FirstVisit me={me()} />}>
        <Columns>
          <Column>
            <Show when={things()[0]}>{(thing) => <FirstThing thing={thing()} />}</Show>
            <Show when={things().length > 1}>
              <OtherThings things={things().slice(1)} />
            </Show>
            <YourProjects me={me()} projects={projects().projects} faults={projects().faults} />
          </Column>
          <Column>
            <WaitingInProjects projects={projects().projects} />
            <DoSomething paths={paths()} />
          </Column>
        </Columns>
      </Show>
    </Page>
  );
}
