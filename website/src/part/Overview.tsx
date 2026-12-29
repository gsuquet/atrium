import type { ComponentSeen, ProjectSeen, Run, VersionsSeen } from "@atrium/core";
import { For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { Row, type RowContent, Rows } from "../components/Row.tsx";
import type { State } from "../components/StatusMark.tsx";
import { hrefs } from "../router.ts";
import { Column, Columns, Section } from "../shell/Page.tsx";
import { statusOfPreview, waitingIn } from "../states.ts";
import { audienceWords, count, euros, list } from "../words.ts";
import { Details } from "./Details.tsx";
import { Gone } from "./Gone.tsx";
import { Now } from "./Now.tsx";
import { liveStatus, mayChange, monthly, usersOf } from "./things.ts";

function previewsIn({ previews }: VersionsSeen): string {
  if (previews.length === 0) return "No preview waits";
  const ready = previews.filter(({ state }) => state === "ready").length;
  return `${count(previews.length, "preview")}, ${ready} ready`;
}

const liveWords: Partial<Record<State, string>> = {
  running: "is going live",
  failed: "did not go live",
};

function liveRow({ name, versions }: ComponentSeen, state: State, href: string): RowContent {
  const row = { icon: "rocket", href } as const;
  if (versions === undefined) {
    return {
      ...row,
      title: "Its versions are in Git",
      detail: `Atrium does not show the versions of ${name} here`,
    };
  }
  if (versions === "unknown") {
    return { ...row, title: "Its versions could not be read", detail: "Read them again" };
  }
  const title = versions.live
    ? `${versions.live.name} ${liveWords[state] ?? "is live"}`
    : "Nothing is live yet";
  return { ...row, title, detail: previewsIn(versions) };
}

function reachRow(project: ProjectSeen, { name, type }: ComponentSeen, connections: string) {
  const open = project.endpoints.filter(({ to, openTo }) => to === name && openTo !== "nobody");
  const [first] = open;
  const icon = "shield" as const;
  if (first && open.length === 1) {
    return {
      icon,
      title: `${audienceWords(first.openTo, project.owner)} can open it`,
      detail: first.address,
      href: hrefs.endpoint(project.name, first.address),
    };
  }
  if (first) {
    return {
      icon,
      title: `${open.length} addresses lead to it`,
      detail: list(open.map(({ address }) => address)),
      href: connections,
    };
  }
  return type === "web-app" || type === "service"
    ? {
        icon,
        title: "Only its own project can reach it",
        detail: "No address is open",
        href: connections,
      }
    : undefined;
}

function sourceOf({ source }: ComponentSeen) {
  return "repository" in source
    ? { name: "Code", value: source.repository }
    : { name: "Image", value: source.image };
}

export function Overview(props: {
  project: ProjectSeen;
  thing: ComponentSeen;
  changes: readonly Run[];
}) {
  const { projects } = useAtrium();
  const tab = (name: "versions" | "connections") =>
    hrefs.component(props.project.name, props.thing.name, name);
  const runs = () => !props.project.retired && !props.thing.retired;
  const reach = () => reachRow(props.project, props.thing, tab("connections"));
  const uses = () => list(props.thing.uses);
  const users = () =>
    list(usersOf(projects().projects, props.thing.name).map((one) => one.thing.name));
  const waiting = () =>
    waitingIn([props.project]).filter(({ component }) => component.name === props.thing.name);
  return (
    <Columns>
      <Column>
        <Gone project={props.project} thing={props.thing} />
        <Now changes={props.changes} />
        <Rows>
          <Show when={runs()}>
            <Row
              {...liveRow(
                props.thing,
                liveStatus(props.changes, props.thing.name).state,
                tab("versions"),
              )}
            />
          </Show>
          <Show when={runs() && reach()}>{(row) => <Row {...row()} />}</Show>
          <Row
            icon="waypoints"
            title={uses() ? `It uses ${uses()}` : "It uses nothing else"}
            detail={users() ? `Used by ${users()}` : "No component you can see uses it"}
            href={tab("connections")}
          />
          <Show when={runs()}>
            <Row
              icon="wallet"
              title={monthly(euros(props.thing.cost), props.thing.cost)}
              detail={`See all costs of ${props.project.name}`}
              href={hrefs.project(props.project.name, "cost")}
            />
          </Show>
        </Rows>
      </Column>
      <Column>
        <Show when={waiting().length > 0}>
          <Section
            title="Waiting"
            end={<TextButton href={tab("versions")}>All versions</TextButton>}
          >
            <Rows>
              <For each={waiting()} keyed={({ preview }) => preview.id}>
                {(one) => (
                  <Row
                    icon="arrow-up-from-line"
                    title={one().preview.name}
                    detail={one().preview.why ?? one().preview.note}
                    status={statusOfPreview(one().preview)}
                    href={tab("versions")}
                  />
                )}
              </For>
            </Rows>
          </Section>
        </Show>
        <Details
          path={props.thing.path}
          more={[sourceOf(props.thing)]}
          retire={props.project.may === "own" && mayChange(props) ? props.thing.name : undefined}
        />
      </Column>
    </Columns>
  );
}
