import type { ComponentSeen, ProjectSeen, Run, VersionsSeen } from "@atrium/core";
import { Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { Row, type RowContent, RowList, Rows } from "../components/Row.tsx";
import { RetiredCard } from "../project/Retired.tsx";
import { hrefs } from "../router.ts";
import { Column, Columns, Section } from "../shell/Page.tsx";
import { retired, rowOfWaiting, waitingIn } from "../states.ts";
import { isKept } from "../things.ts";
import { aMonth, audienceWords, count, list } from "../words.ts";
import { Details } from "./Details.tsx";
import { liveNow } from "./live.ts";
import { Now } from "./Now.tsx";
import { mayChange, placedPart, usersOf } from "./things.ts";

function previewsIn({ previews }: VersionsSeen): string {
  if (previews.length === 0) return "No preview waits";
  const ready = previews.filter(({ state }) => state === "ready").length;
  return `${count(previews.length, "preview")}, ${ready} ready`;
}

function liveRow(
  { name, versions }: ComponentSeen,
  changes: readonly Run[],
  href: string,
): RowContent {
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
  const { runs, next, status } = liveNow(changes, name, versions);
  const previews = previewsIn(versions);
  if (!next) {
    return {
      ...row,
      title: runs ? `${runs.name} is live` : "Nothing is live yet",
      detail: previews,
    };
  }
  return {
    ...row,
    title: `${next.name} ${status.state === "running" ? "is going live" : "did not go live"}`,
    detail: `${runs ? `${runs.name} still runs` : "Nothing runs on Live now"}. ${previews}`,
  };
}

function reachRow(
  project: ProjectSeen,
  { name, canHaveEndpoint }: ComponentSeen,
  connections: string,
) {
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
  const runs = () => !props.project.retired && !props.thing.retired;
  const reach = () => reachRow(props.project, props.thing, tab("connections"));
  const uses = () => list(props.thing.uses);
  const lost = () =>
    runs()
      ? props.thing.uses.filter((name) => {
          const used = placedPart(projects().projects, name);
          return used && !isKept(used.thing);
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
          <Show when={runs()}>
            <Row {...liveRow(props.thing, props.changes, tab("versions"))} />
          </Show>
          <Show when={runs() && reach()}>{(row) => <Row {...row()} />}</Show>
          <Row
            icon="waypoints"
            title={uses() ? `It uses ${uses()}` : "It uses nothing else"}
            detail={lost().length > 0 ? outOfReach(lost(), props.thing.name) : usedBy()}
            status={lost().length > 0 ? retired : undefined}
            href={tab("connections")}
          />
          <Show when={runs()}>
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
