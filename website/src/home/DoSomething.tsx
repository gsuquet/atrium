import type { PathAnswer } from "@atrium/core";
import { For } from "solid-js";
import { TextButton } from "../components/Button.tsx";
import { Icon } from "../components/Icon.tsx";
import { useful } from "../paths/useful.ts";
import { hrefs } from "../router.ts";
import { Section } from "../shell/Page.tsx";
import { iconOfPath } from "../states.ts";
import "../components/layers.css";
import "./DoSomething.css";

export function DoSomething(props: { paths: readonly PathAnswer[] }) {
  return (
    <Section title="Do something">
      <ul class="tiles">
        <For each={useful(props.paths, 3)} keyed={({ id }) => id}>
          {(path) => (
            <li>
              <a class="sky" href={hrefs.path({ path: path().id })}>
                <Icon name={iconOfPath(path().id)} size={24} />
                {path().name}
              </a>
            </li>
          )}
        </For>
      </ul>
      <div>
        <TextButton href={hrefs.paths()}>All {props.paths.length} paths</TextButton>
      </div>
    </Section>
  );
}
