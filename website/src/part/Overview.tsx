import type { ComponentSeen, EndpointSeen, ProjectSeen, Run, VersionsSeen } from "@atrium/core";
import { Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { Row, type RowContent, RowList, Rows } from "../components/Row.tsx";
import { RetiredCard } from "../project/Retired.tsx";
import { hrefs } from "../router.ts";
import { Column, Columns, Section } from "../shell/Page.tsx";
import { retired, rowOfWaiting, waitingIn } from "../states.ts";
import { isClosed, isGone, isKept, whoOpens } from "../things.ts";
import { aMonth, count, list } from "../words.ts";
import { Details } from "./Details.tsx";
import { Now } from "./Now.tsx";
import { mayChange, placedPart, usersOf } from "./things.ts";

function previewsIn({ previews }: VersionsSeen): string {
  if (previews.length === 0) return "No preview waits";
  const ready = previews.filter(({ state }) => state === "ready").length;
  return `${count(previews.length, "preview")}, ${ready} ready`;
}

function liveRow({ name, versions }: ComponentSeen, href: string): RowContent {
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
  const { live, next } = versions;
  const previews = previewsIn(versions);
  if (!next) {
    return {
      ...row,
      title: live ? `${live.name} is live` : "Nothing is live yet",
      detail: previews,
    };
  }
  return {
    ...row,
    title: `${next.name} ${next.state === "moving" ? "is going live" : "did not go live"}`,
    detail: `${live ? `${live.name} still runs` : "Nothing runs on Live now"}. ${previews}`,
  };
}

function openedAs(endpoint: EndpointSeen, owner: string) {
  const { address, unsettled } = endpoint;
  if (!unsettled) return { title: whoOpens(endpoint, owner), detail: address };
  return unsettled.state === "moving"
    ? { title: `Who can open ${address} is changing`, detail: "Look at the change" }
    : { title: `The last change of ${address} did not work`, detail: "Find out why" };
}

function reachRow(
  project: ProjectSeen,
  { name, canHaveEndpoint }: ComponentSeen,
  connections: string,
) {
  const open = project.endpoints.filter((one) => one.to === name && !isClosed(one));
  const [first] = open;
  const icon = "shield" as const;
  if (first && open.length === 1) {
    return {
      icon,
      ...openedAs(first, project.owner),
      href: hrefs.endpoint(project.name, first.address),
    };
  }
  if (first) {
    return {
      icon,
      title: `${open.length} endpoints lead to it`,
      detail: list(open.map(({ address }) => address)),
      href: connections,
    };
  }
  return canHaveEndpoint
    ? {
        icon,
        title: "Only its own project can reach it",
        detail: "No endpoint is open",
        href: connections,
      }
    : undefined;
}

const outOfReach = (lost: readonly string[], component: string) =>
  lost.length === 1
    ? `${lost[0]} is retired, so ${component} cannot reach it`
    : `${list(lost)} are retired, so ${component} cannot reach them`;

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
  const isThere = () => !isGone(props.project) && !isGone(props.thing);
  const isInGit = () => isKept(props.project) && isKept(props.thing);
  const reach = () => reachRow(props.project, props.thing, tab("connections"));
  const uses = () => list(props.thing.uses);
  const lost = () =>
    isThere()
      ? props.thing.uses.filter((name) => {
          const used = placedPart(projects().projects, name);
          return used && isGone(used.thing);
        })
      : [];
  const users = () =>
    list(usersOf(projects().projects, props.thing.name).map((one) => one.thing.name));
  const usedBy = () => (users() ? `Used by ${users()}` : "No component you can see uses it");
  const waiting = () =>
    waitingIn([props.project]).filter(({ component }) => component.name === props.thing.name);
  return (
    <Columns>
      <Column>
        <RetiredCard project={props.project} part={props.thing} />
        <Now changes={props.changes} />
        <Rows>
          <Show when={isInGit()}>
            <Row {...liveRow(props.thing, tab("versions"))} />
          </Show>
          <Show when={isThere() && reach()}>{(row) => <Row {...row()} />}</Show>
          <Row
            icon="waypoints"
            title={uses() ? `It uses ${uses()}` : "It uses nothing else"}
            detail={lost().length > 0 ? outOfReach(lost(), props.thing.name) : usedBy()}
            status={lost().length > 0 ? retired : undefined}
            href={tab("connections")}
          />
          <Show when={isThere()}>
            <Row
              icon="wallet"
              title={aMonth(props.thing.cost)}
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
            <RowList rows={waiting().map((one) => rowOfWaiting(one, props.project.name))} />
          </Section>
        </Show>
        <Details
          path={props.thing.path}
          more={[sourceOf(props.thing)]}
          retire={mayChange(props) ? props.thing.name : undefined}
        />
      </Column>
    </Columns>
  );
}
