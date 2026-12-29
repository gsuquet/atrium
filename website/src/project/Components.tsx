import type { ComponentSeen, EndpointSeen, ProjectSeen, ResourceSeen } from "@atrium/core";
import { For, Show } from "solid-js";
import { type Atrium, useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { ProjectMap } from "../components/ProjectMap.tsx";
import { Switch } from "../components/Switch.tsx";
import { address, go, hrefs, searchFor } from "../router.ts";
import { Section } from "../shell/Page.tsx";
import { iconOfPath, iconOfType, retired } from "../states.ts";
import { audienceWords, day, list } from "../words.ts";
import { Empty, isEmpty } from "./Empty.tsx";
import { Faults } from "./Faults.tsx";
import { mapOf } from "./map.ts";
import { type Part, Parts } from "./Parts.tsx";
import { faultsOf, statusOfPart } from "./state.ts";
import { isKept, mayAdd, partsOf, runsAt } from "./words.ts";
import "./Components.css";

const lastOf = (text: string) => text.slice(text.lastIndexOf("/") + 1);

function componentFacts({ versions, source }: ComponentSeen): Part["facts"] {
  if (versions === "unknown") return [{ name: "Live", value: "Cannot be read now" }];
  if (versions) {
    return [
      { name: "Previews", value: `${versions.previews.length}` },
      { name: "Live", value: versions.live?.name ?? "Nothing yet" },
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

const isComponent = (part: ComponentSeen | ResourceSeen): part is ComponentSeen => "uses" in part;

function partSeen(atrium: Atrium, project: string, part: ComponentSeen | ResourceSeen): Part {
  const known = isComponent(part)
    ? { href: hrefs.component(project, part.name), facts: componentFacts(part) }
    : { href: hrefs.resource(project, part.name), facts: resourceFacts(part) };
  return {
    name: part.name,
    icon: iconOfType(part.type),
    detail: `${part.typeName}, ${runsAt(part.runs)}`,
    ...known,
    ...(part.retired
      ? { status: retired, facts: [{ name: "Kept until", value: day(part.retired.until) }] }
      : { status: statusOfPart(atrium, project, part.name) }),
  };
}

const endpointSeen = ({ name, owner }: ProjectSeen, endpoint: EndpointSeen): Part => ({
  name: endpoint.address,
  href: hrefs.endpoint(name, endpoint.address),
  icon: "globe",
  detail: `Leads to ${endpoint.to}`,
  facts: [{ name: "Who can open it", value: audienceWords(endpoint.openTo, owner) }],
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
  const atrium = useAtrium();
  const seen = (parts: readonly (ComponentSeen | ResourceSeen)[]) =>
    parts.map((part) => partSeen(atrium, props.project.name, part));
  const kept = () => partsOf(props.project).filter(isKept);
  return (
    <>
      <PartsSection title="Components" parts={seen(kept().filter(isComponent))} />
      <PartsSection title="Resources" parts={seen(kept().filter((part) => !isComponent(part)))} />
      <PartsSection
        title="Addresses"
        parts={props.project.endpoints.map((one) => endpointSeen(props.project, one))}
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
  const atrium = useAtrium();
  const name = () => props.project.name;
  return (
    <Show when={viewNow() === "Map"} fallback={<PartsList project={props.project} />}>
      <ProjectMap
        {...mapOf(props.project, (part) => statusOfPart(atrium, name(), part))}
        title={`The project ${name()}`}
        moreHref={hrefs.project(name(), "components")}
      />
    </Show>
  );
}

export function Components(props: { project: ProjectSeen }) {
  const atrium = useAtrium();
  return (
    <div class="in-project">
      <Faults faults={faultsOf(atrium, props.project.name)} />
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
