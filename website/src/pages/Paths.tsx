import type { PathAnswer } from "@atrium/core";
import { createSignal, For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { PathStack } from "../components/Stack.tsx";
import { useful } from "../home/useful.ts";
import { pathsFor } from "../paths/find.ts";
import { PathGroup } from "../paths/PathGroup.tsx";
import { PathRows } from "../paths/PathRows.tsx";
import { Search } from "../paths/Search.tsx";
import { address, hrefs, searchFor } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Columns, Page, Section } from "../shell/Page.tsx";
import { iconOfPath } from "../states.ts";
import { count } from "../words.ts";
import "../paths/Paths.css";

const question = "What do you want to do?";
const groups = ["Create", "Change", "End"] as const;

const layerOf = ({ id, name }: PathAnswer) => ({
  title: name,
  icon: iconOfPath(id),
  href: hrefs.path({ path: id }),
});

function AllPaths(props: { paths: readonly PathAnswer[] }) {
  const inGroup = (group: PathAnswer["group"]) =>
    props.paths.filter((path) => path.group === group);
  return (
    <Columns>
      <Show when={useful(props.paths, 4).length > 0}>
        <Section title="You need these most">
          <PathStack layers={useful(props.paths, 4).map(layerOf)} />
        </Section>
      </Show>
      <Section title={`All ${props.paths.length} paths`}>
        <For each={groups}>
          {(group) => (
            <Show when={inGroup(group).length > 0}>
              <PathGroup name={group} paths={inGroup(group)} />
            </Show>
          )}
        </For>
      </Section>
    </Columns>
  );
}

function Found(props: { find: string; paths: readonly PathAnswer[]; onShowAll: () => void }) {
  return (
    <div class="found">
      <Show when={props.paths.length > 0}>
        <Section title={count(props.paths.length, "path")}>
          <PathRows paths={props.paths} />
        </Section>
      </Show>
      <p role="status" class={{ unseen: props.paths.length > 0 }}>
        {props.paths.length > 0
          ? `Found ${count(props.paths.length, "path")}`
          : `No path answers “${props.find}”. Try another word.`}
      </p>
      <div>
        <TextButton onPress={props.onShowAll}>Show all the paths</TextButton>
      </div>
    </div>
  );
}

export function Paths(_props: PageProps) {
  const { paths } = useAtrium();
  let field!: HTMLInputElement;
  const [find, setFind] = createSignal(
    () => new URLSearchParams(address().search).get("find") ?? "",
  );
  const search = (words: string) => {
    setFind(words);
    history.replaceState(null, "", `/paths${searchFor(words.trim() ? { find: words } : {})}`);
  };
  return (
    <Page title={question}>
      <Search
        label={question}
        hint="For example website, database or undo."
        value={find()}
        onFind={search}
        field={(element) => {
          field = element;
        }}
      />
      <Show when={find().trim()} fallback={<AllPaths paths={paths()} />}>
        {(words) => (
          <Found
            find={words()}
            paths={pathsFor(words(), paths())}
            onShowAll={() => {
              search("");
              field.focus();
            }}
          />
        )}
      </Show>
    </Page>
  );
}
