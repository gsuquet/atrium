import type {
  ComponentSeen,
  Next,
  PreviewSeen,
  ProjectSeen,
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
import { isGone } from "../things.ts";
import { sentence } from "../words.ts";

const live: Status = { state: "works", word: "Live" };
const earlier: Status = { state: "not-yet", word: "Earlier" };
const goingLive: Status = { state: "running", word: "Going live" };
const unsure: Status = { state: "running", word: "No word yet" };
const before: Status = { state: "not-yet", word: "Live before" };
const notLive: Status = { state: "failed", word: "Did not go live" };

const to = (path: "live" | "back", what: string, { id }: Version) =>
  hrefs.path({ path, answers: { what, version: id } });

function Previews(props: { name: string; previews: readonly PreviewSeen[]; may: boolean }) {
  return (
    <Section title="Previews">
      <For
        each={props.previews}
        keyed={({ id }) => id}
        fallback={<p>No preview is waiting. Each proposed change gets its own.</p>}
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

const statusOfNext = ({ state, noReport }: Next) => {
  if (state === "failed") return notLive;
  return noReport ? unsure : goingLive;
};

const layerOf = ({ name, note }: Version) => ({ title: name, detail: note });

function whyNotShown({ thing, project }: { thing: ComponentSeen; project: ProjectSeen }) {
  const retired = [thing, project].find((one) => one.retired !== undefined);
  if (!retired) return undefined;
  if (isGone(retired)) return `${retired.name} is retired. Nothing of it runs.`;
  return retired.unsettled?.state === "moving"
    ? `${retired.name} is being retired.`
    : `The change that retires ${retired.name} did not work.`;
}

function OnLive(props: { name: string; versions: VersionsSeen; may: boolean }) {
  const goBack = (version: Version) =>
    props.may
      ? [{ label: `Go back to ${version.name}`, href: to("back", props.name, version) }]
      : [];
  const layers = () => {
    const { live: runs, next, older } = props.versions;
    return [
      ...(runs
        ? [
            {
              ...layerOf(runs),
              status: next?.noReport ? before : live,
              actions: next ? goBack(runs) : [],
            },
          ]
        : []),
      ...older.map((version) => ({
        ...layerOf(version),
        status: version.failed ? notLive : earlier,
        actions: goBack(version),
      })),
    ];
  };
  return (
    <>
      <Show when={props.versions.next}>
        {(next) => (
          <Section title="Next version">
            <VersionStack layers={[{ ...layerOf(next()), status: statusOfNext(next()) }]} />
            <Show when={next().noReport}>
              <p>{next().name} is in Git. Nothing says yet whether it runs.</p>
            </Show>
          </Section>
        )}
      </Show>
      <Section title="On Live">
        <Show when={!props.versions.live && !props.versions.next?.noReport}>
          <p>{props.versions.next ? "Nothing runs on Live now." : "Nothing is live yet."}</p>
        </Show>
        <Show when={layers().length > 0}>
          <VersionStack layers={layers()} />
        </Show>
      </Section>
    </>
  );
}

export function Versions(props: { project: ProjectSeen; thing: ComponentSeen }) {
  const { again } = useAtrium();
  let place!: HTMLDivElement;
  const versions = () => props.thing.versions;
  const seen = () => {
    const found = versions();
    return typeof found === "object" ? found : undefined;
  };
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
        <Match when={whyNotShown(props)}>{(why) => <p>{why()}</p>}</Match>
        <Match when={versions() === "unknown"}>
          <Section title="On Live">
            <p>
              Atrium could not read the versions of {props.thing.name} now. What runs is the same.
              It tries again within 5 minutes.
            </p>
            <div>
              <Button kind="quiet" onPress={again}>
                Read again
              </Button>
            </div>
          </Section>
        </Match>
        <Match when={seen()?.why}>{(why) => <p>{why()}</p>}</Match>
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
                <OnLive name={props.thing.name} versions={found()} may={found().mayMove} />
              </Column>
            </Columns>
          )}
        </Match>
      </Switch>
    </div>
  );
}
