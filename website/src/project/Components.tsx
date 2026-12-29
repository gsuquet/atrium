import type { ComponentSeen, EndpointSeen, ProjectSeen, ResourceSeen, Run } from "@atrium/core";
import { For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { ProjectMap } from "../components/ProjectMap.tsx";
import { Switch } from "../components/Switch.tsx";
import { liveNow } from "../part/live.ts";
import { address, go, hrefs, searchFor } from "../router.ts";
import { Section } from "../shell/Page.tsx";
import { iconOfPath, iconOfType, statusOfEndpoint, statusOfThing } from "../states.ts";
import { isComponent, isKept, mayAdd, partsOf, type Part as Thing } from "../things.ts";
import { audienceWords, day, list, onPlace } from "../words.ts";
import { Empty, isEmpty } from "./Empty.tsx";
import { mapOf } from "./map.ts";
import { PartlyRead } from "./PartlyRead.tsx";
import { type Part, Parts } from "./Parts.tsx";
import "./Components.css";

const lastOf = (text: string) => text.slice(text.lastIndexOf("/") + 1);

function componentFacts(
  { name, versions, source }: ComponentSeen,
  changes: readonly Run[],
): Part["facts"] {
  if (versions === "unknown") return [{ name: "Live", value: "Cannot be read now" }];
  if (versions) {
    const { runs, next } = liveNow(changes, name, versions);
    return [
      { name: "Previews", value: `${versions.previews.length}` },
      { name: "Live", value: runs?.name ?? (next ? "Nothing now" : "Nothing yet") },
    ];
  }
  return "image" in source
    ? [{ name: "Image", value: lastOf(source.image) }]
    : [{ name: "Repository", value: lastOf(source.repository) }];
}

const resourceFacts = ({ gigabytes, usedBy }: ResourceSeen): Part["facts"] => [
  ...(gigabytes === undefined ? [] : [{ name: "Size", value: `${gigabytes} GB` }]),
  { name: "Used by", value: list(usedBy) || "Nothing yet" },
];

function partSeen(project: ProjectSeen, part: Thing, changes: readonly Run[]): Part {
  const known = isComponent(part)
    ? { href: hrefs.component(project.name, part.name), facts: componentFacts(part, changes) }
    : { href: hrefs.resource(project.name, part.name), facts: resourceFacts(part) };
  return {
    name: part.name,
    icon: iconOfType(part.type),
    detail: `${part.typeName}, ${onPlace(part.runs)}`,
    ...known,
    status: statusOfThing(changes, {
      name: part.name,
      retired: project.retired ?? part.retired,
    }),
    ...(part.retired ? { facts: [{ name: "Kept until", value: day(part.retired.until) }] } : {}),
  };
}

const endpointSeen = (
  project: ProjectSeen,
  endpoint: EndpointSeen,
  changes: readonly Run[],
): Part => ({
  name: endpoint.address,
  href: hrefs.endpoint(project.name, endpoint.address),
  icon: "globe",
  detail: `Leads to ${endpoint.to}`,
  status: statusOfEndpoint(changes, project, endpoint),
  facts: [{ name: "Who can open it", value: audienceWords(endpoint.openTo, project.owner) }],
});

function PartsSection(props: { title: string; parts: readonly Part[] }) {
  return (
    <Show when={props.parts.length > 0}>
      <Section title={props.title}>
        <Parts parts={props.parts} />
      </Section>
    </Show>
  );
}

function PartsList(props: { project: ProjectSeen }) {
  const { changes } = useAtrium();
  const seen = (parts: readonly Thing[]) =>
    parts.map((part) => partSeen(props.project, part, changes()));
  const kept = () => partsOf(props.project).filter(isKept);
  return (
    <>
      <PartsSection title="Components" parts={seen(kept().filter(isComponent))} />
      <PartsSection title="Resources" parts={seen(kept().filter((part) => !isComponent(part)))} />
      <PartsSection
        title="Endpoints"
        parts={props.project.endpoints.map((one) => endpointSeen(props.project, one, changes()))}
      />
      <PartsSection
        title="Retired"
        parts={seen(partsOf(props.project).filter((part) => !isKept(part)))}
      />
    </>
  );
}

const addPaths = ["component", "resource", "endpoint"];

function Add(props: { project: string }) {
  const { paths } = useAtrium();
  return (
    <div class="add">
      <For each={paths().filter(({ id }) => addPaths.includes(id))} keyed={({ id }) => id}>
        {(path) => (
          <TextButton
            icon={iconOfPath(path().id)}
            href={hrefs.path({ path: path().id, answers: { project: props.project } })}
          >
            {path().name}
          </TextButton>
        )}
      </For>
    </div>
  );
}

const views = ["List", "Map"] as const;

const viewNow = (): (typeof views)[number] =>
  new URLSearchParams(address().search).get("view") === "map" ? "Map" : "List";

function show(project: string, view: (typeof views)[number]) {
  const search = searchFor(view === "Map" ? { view: "map" } : {});
  go(`${hrefs.project(project, "components")}${search}`, { replace: true, stay: true });
}

function Filled(props: { project: ProjectSeen }) {
  const { changes } = useAtrium();
  const name = () => props.project.name;
  return (
    <Show when={viewNow() === "Map"} fallback={<PartsList project={props.project} />}>
      <ProjectMap
        {...mapOf(props.project, (part) => statusOfThing(changes(), { name: part }))}
        title={`The project ${name()}`}
        moreHref={hrefs.project(name(), "components")}
      />
    </Show>
  );
}

export function Components(props: { project: ProjectSeen }) {
  return (
    <div class="in-project">
      <PartlyRead project={props.project} />
      <Show when={!isEmpty(props.project)} fallback={<Empty project={props.project} />}>
        <div class="above-parts">
          <Switch
            label="How to see it"
            choices={views}
            chosen={viewNow()}
            onChoose={(view) => show(props.project.name, view)}
          />
          <Show when={mayAdd(props.project)}>
            <Add project={props.project.name} />
          </Show>
        </div>
        <Filled project={props.project} />
      </Show>
    </div>
  );
}
