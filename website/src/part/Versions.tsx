import type {
  ComponentSeen,
  PreviewSeen,
  ProjectSeen,
  Run,
  Version,
  VersionsSeen,
} from "@atrium/core";
import { createEffect, For, Match, Show, Switch } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Button } from "../components/Button.tsx";
import { Preview } from "../components/Preview.tsx";
import { VersionStack } from "../components/Stack.tsx";
import type { Status } from "../components/StatusMark.tsx";
import { hrefs } from "../router.ts";
import { Column, Columns, Section } from "../shell/Page.tsx";
import { statusOfPreview } from "../states.ts";
import { liveStatus, mayChange, sentence } from "./things.ts";

const earlier: Status = { state: "not-yet", word: "Earlier" };

const to = (path: "live" | "back", what: string, { id }: Version) =>
  hrefs.path({ path, answers: { what, version: id } });

function Previews(props: { name: string; previews: readonly PreviewSeen[]; may: boolean }) {
  return (
    <Section title="Previews">
      <For
        each={props.previews}
        keyed={({ id }) => id}
        fallback={<p>No preview is waiting. Each new branch gets its own.</p>}
      >
        {(preview) => (
          <Preview
            branch={preview().name}
            detail={[preview().note, preview().why]
              .flatMap((one) => (one ? [sentence(one)] : []))
              .join(" ")}
            address={preview().address}
            status={statusOfPreview(preview())}
            action={
              props.may && preview().state === "ready"
                ? { label: "Put it live", href: to("live", props.name, preview()) }
                : undefined
            }
          />
        )}
      </For>
    </Section>
  );
}

function OnLive(props: { name: string; versions: VersionsSeen; status: Status; may: boolean }) {
  const layers = () => [
    ...(props.versions.live ? [{ ...layerOf(props.versions.live), status: props.status }] : []),
    ...props.versions.older.map((version) => ({
      ...layerOf(version),
      status: earlier,
      actions:
        props.may && props.versions.live
          ? [{ label: `Go back to ${version.name}`, href: to("back", props.name, version) }]
          : [],
    })),
  ];
  return (
    <Section title="On Live">
      <Show when={props.versions.live} fallback={<p>Nothing is live yet.</p>}>
        <VersionStack layers={layers()} />
      </Show>
    </Section>
  );
}

const layerOf = ({ name, note }: Version) => ({ title: name, detail: note });

export function Versions(props: {
  project: ProjectSeen;
  thing: ComponentSeen;
  changes: readonly Run[];
}) {
  const { again } = useAtrium();
  let place!: HTMLDivElement;
  const versions = () => props.thing.versions;
  const seen = () => {
    const found = versions();
    return typeof found === "object" ? found : undefined;
  };
  const gone = () =>
    [props.thing, props.project].find(({ retired }) => retired !== undefined)?.name;
  createEffect(versions, (now, before) => {
    if (before === "unknown" && now !== before && document.activeElement === document.body) {
      place.focus({ preventScroll: true });
    }
  });
  return (
    <div tabindex="-1" ref={place}>
      <Switch
        fallback={
          <p>
            Atrium does not show the versions of {props.thing.name} here. Git has them.
            {"image" in props.thing.source ? ` It is made from ${props.thing.source.image}.` : ""}
          </p>
        }
      >
        <Match when={gone()}>{(name) => <p>{name()} is retired. Nothing of it runs.</p>}</Match>
        <Match when={versions() === "unknown"}>
          <Section title="On Live">
            <p>
              Atrium could not read the versions of {props.thing.name} now. What runs is the same.
            </p>
            <div>
              <Button kind="quiet" onPress={again}>
                Read again
              </Button>
            </div>
          </Section>
        </Match>
        <Match when={seen()}>
          {(found) => (
            <Columns>
              <Column>
                <Previews
                  name={props.thing.name}
                  previews={found().previews}
                  may={mayChange(props)}
                />
              </Column>
              <Column>
                <OnLive
                  status={liveStatus(props.changes, props.thing.name)}
                  name={props.thing.name}
                  versions={found()}
                  may={mayChange(props)}
                />
              </Column>
            </Columns>
          )}
        </Match>
      </Switch>
    </div>
  );
}
