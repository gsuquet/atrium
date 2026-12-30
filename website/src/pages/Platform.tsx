import type { FaultSeen, Holder, PlaceSeen, PlatformSeen } from "@atrium/core";
import { createMemo, type Element, For, Match, Show, Switch } from "solid-js";
import { api } from "../api.ts";
import { useAtrium } from "../atrium.ts";
import { Facts } from "../components/Facts.tsx";
import { Mistakes } from "../components/Mistakes.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { Tabs } from "../components/Tabs.tsx";
import { mistakesOf } from "../project/mistakes.ts";
import { go, hrefs, type PlatformTab } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Column, Page, Section } from "../shell/Page.tsx";
import { iconOfPlace } from "../states.ts";
import { count, euros, list, onPlace, tabTitle, upper } from "../words.ts";
import { Kept } from "./Kept.tsx";
import { limitsInWords, retiredIn, whatRunsIn, whereItIs } from "./platformWords.ts";
import "./Platform.css";

const tabs: Record<string, PlatformTab | undefined> = {
  Infrastructure: undefined,
  Types: "types",
  Rules: "rules",
  Access: "access",
};

const keeps = ({ previews, backups }: PlaceSeen) => {
  const kept = [...(previews ? ["previews"] : []), ...(backups ? ["backups"] : [])];
  return kept.length > 0 ? `Makes ${list(kept)}.` : "No previews and no backups.";
};

function Faults(props: { faults: readonly FaultSeen[] }) {
  const { projects } = useAtrium();
  return (
    <Show when={props.faults.length > 0}>
      <Section title="Files with a mistake" detail="Correct them in Git.">
        <Mistakes mistakes={mistakesOf(props.faults, projects().projects)} />
      </Section>
    </Show>
  );
}

function Places(props: { seen: PlatformSeen }) {
  return (
    <Section title="Where projects run">
      <Rows>
        <For each={props.seen.places}>
          {(place) => (
            <Row
              title={place.name}
              detail={`${whatRunsIn(place, retiredIn(props.seen, place))}. ${keeps(place)}`}
              icon={iconOfPlace(place)}
              end={place.home ? whereItIs(place) : undefined}
              href={hrefs.place(place.id)}
            />
          )}
        </For>
      </Rows>
    </Section>
  );
}

function typesIn(places: readonly PlaceSeen[]) {
  const types = new Map<string, Map<number, string[]>>();
  for (const place of places) {
    for (const { name, cost } of place.offers) {
      const prices = types.get(name) ?? new Map<number, string[]>();
      types.set(name, prices.set(cost, [...(prices.get(cost) ?? []), onPlace(place)]));
    }
  }
  return [...types].map(([name, prices]) => ({
    name,
    value: [...prices]
      .sort(([one], [other]) => one - other)
      .map(([cost, where]) => `${euros(cost)} ${where.join(" or ")}`)
      .join(", "),
  }));
}

function Types(props: { seen: PlatformSeen }) {
  return (
    <Column>
      <Section
        title="Who provides new storage"
        detail="To name one, write it as keeper in the file of the type, in types/resources, in Git. New storage then has only its language and sizes, which its own page shows. Otherwise Atrium takes one close to what uses it. A project does not see who it is, and what exists stays where it is."
      >
        <Facts
          facts={props.seen.storage.map(({ name, place }) => ({
            name,
            value: place ? upper(onPlace(place)) : "Atrium chooses",
          }))}
        />
      </Section>
      <Section
        title="What a project can use"
        detail="Where each type can run, and its cost a month. Each type has a file in types, in Git."
      >
        <Facts facts={typesIn(props.seen.places)} />
      </Section>
      <Section title="What is kept now" detail="Of all projects, and who provides it.">
        <Show when={props.seen.resources.length > 0} fallback={<p>Nothing is kept yet.</p>}>
          <Kept resources={props.seen.resources} saysWhere />
        </Show>
      </Section>
    </Column>
  );
}

function Rules(props: { seen: PlatformSeen }) {
  return (
    <Section
      title="What everyone follows"
      detail="These rules are written in platform.yaml. To change one, change that file in Git."
    >
      <Facts
        facts={[
          {
            name: props.seen.domains.length === 1 ? "Domain" : "Domains",
            value: list(props.seen.domains) || "None",
          },
          {
            name: "Each person or group may use",
            value: limitsInWords(props.seen.limits),
          },
          { name: "Retired data is kept", value: count(props.seen.retiredDays, "day") },
          {
            name: "Atrium tries first",
            value: props.seen.first === "home" ? "A place at home" : "The cheapest place",
          },
        ]}
      />
    </Section>
  );
}

const rowOf = ({ name, runsPlatform, limits }: Holder) => ({
  title: name,
  detail: limitsInWords(limits),
  end: runsPlatform ? "Runs the platform" : undefined,
});

function Holders(props: {
  holders: readonly Holder[];
  folder: string;
  faults: readonly FaultSeen[];
  none: string;
  children: (holder: Holder) => Element;
}) {
  const isBroken = () => props.faults.some(({ path }) => path.startsWith(`${props.folder}/`));
  return (
    <>
      <Show when={props.holders.length > 0}>
        <Rows>
          <For each={props.holders}>{props.children}</For>
        </Rows>
      </Show>
      <Show when={isBroken()}>
        <p>A file in {props.folder} has a mistake. Infrastructure says which one.</p>
      </Show>
      <Show when={props.holders.length === 0 && !isBroken()}>
        <p>{props.none}</p>
      </Show>
    </>
  );
}

function Access(props: { seen: PlatformSeen }) {
  return (
    <Column>
      <Section title="Who may come in">
        <p>
          The sign-in tool, {props.seen.signIn}, knows the people and their groups. Without a file
          in Git, each person may use {limitsInWords(props.seen.limits)}.
        </p>
      </Section>
      <Section title="Groups" detail="With a file in groups, in Git. They can own projects.">
        <Holders
          folder="groups"
          faults={props.seen.faults}
          holders={props.seen.groups}
          none="No group has a file yet."
        >
          {(group) => <Row {...rowOf(group)} icon="users" />}
        </Holders>
      </Section>
      <Section title="Exceptions" detail="People with a file of their own in people, in Git.">
        <Holders
          folder="people"
          faults={props.seen.faults}
          holders={props.seen.people}
          none="Nobody has a file of their own."
        >
          {(person) => <Row {...rowOf(person)} icon="user" href={hrefs.person(person.name)} />}
        </Holders>
      </Section>
    </Column>
  );
}

export function Platform(props: PageProps) {
  const seen = createMemo(() => api.platform());
  const chosen = () =>
    Object.keys(tabs).find((name) => tabs[name] === props.tab) ?? "Infrastructure";
  return (
    <Page title="Platform" tabTitle={tabTitle(chosen(), "Platform", "Infrastructure")}>
      <Tabs
        label="Platform"
        tabs={Object.keys(tabs).map((name) => ({
          name,
          needsALook: name === "Infrastructure" && seen().faults.length > 0,
        }))}
        chosen={chosen()}
        onChoose={(name) => go(hrefs.platform(tabs[name]), { stay: true })}
      >
        <div class="platform">
          <Switch
            fallback={
              <Column>
                <Faults faults={seen().faults} />
                <Places seen={seen()} />
              </Column>
            }
          >
            <Match when={props.tab === "types"}>
              <Types seen={seen()} />
            </Match>
            <Match when={props.tab === "rules"}>
              <Rules seen={seen()} />
            </Match>
            <Match when={props.tab === "access"}>
              <Access seen={seen()} />
            </Match>
          </Switch>
        </div>
      </Tabs>
    </Page>
  );
}
