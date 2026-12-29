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
import { sentence } from "../words.ts";
import { live, liveNow } from "./live.ts";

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

const layerOf = ({ name, note }: Version) => ({ title: name, detail: note });

function OnLive(props: {
  name: string;
  versions: VersionsSeen;
  changes: readonly Run[];
  may: boolean;
}) {
  const now = () => liveNow(props.changes, props.name, props.versions);
  const goBack = (version: Version) =>
    props.may
      ? [{ label: `Go back to ${version.name}`, href: to("back", props.name, version) }]
      : [];
  const layers = () => {
    const { runs, next, earlier: older } = now();
    return [
      ...(runs ? [{ ...layerOf(runs), status: live, actions: next ? goBack(runs) : [] }] : []),
      ...older.map((version) => ({
        ...layerOf(version),
        status: earlier,
        actions: goBack(version),
      })),
    ];
  };
  return (
    <>
      <Show when={now().next}>
        {(next) => (
          <Section title="Next version">
            <VersionStack layers={[{ ...layerOf(next()), status: now().status }]} />
          </Section>
        )}
      </Show>
      <Section title="On Live">
        <Show when={!now().runs}>
          <p>{now().next ? "Nothing runs on Live now." : "Nothing is live yet."}</p>
        </Show>
        <Show when={layers().length > 0}>
          <VersionStack layers={layers()} />
        </Show>
      </Section>
    </>
  );
}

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
                  may={found().mayMove}
                />
              </Column>
              <Column>
                <OnLive
                  changes={props.changes}
                  name={props.thing.name}
                  versions={found()}
                  may={found().mayMove}
                />
              </Column>
            </Columns>
          )}
        </Match>
      </Switch>
    </div>
  );
}
