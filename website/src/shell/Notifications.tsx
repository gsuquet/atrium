import type { Notice, Run } from "@atrium/core";
import { createSignal, For, flush, onSettled, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { TextButton } from "../components/Button.tsx";
import { Notification } from "../components/Notification.tsx";
import { type Status, StatusMark } from "../components/StatusMark.tsx";
import { hrefs, onArrival } from "../router.ts";
import { statusOfRun } from "../states.ts";
import { when } from "../words.ts";
import { Section } from "./Page.tsx";
import "./Notifications.css";

export const idOf = ({ cause, run, title }: Notice) => `${cause} ${run ?? ""} ${title}`;

const groups = [
  { level: "needs-you", title: "Needs you" },
  { level: "your-results", title: "Your results" },
  { level: "later", title: "For later" },
] as const;

function statusOf({ level, run }: Notice, runs: readonly Run[]): Status {
  const found = runs.find(({ id }) => id === run);
  if (found?.state === "done") {
    return { state: "works", word: `Done ${when(found.finishedAt)}` };
  }
  if (found) return statusOfRun(found);
  return level === "needs-you"
    ? { state: "failed", word: "Stopped" }
    : { state: "ready", word: "Not urgent" };
}

const hrefOf = ({ way, run = "" }: Notice) => (way ? hrefs.path(way) : hrefs.change(run));

export function Notifications(props: { onClose: () => void }) {
  const { notices, changes, kept } = useAtrium();
  const [said, setSaid] = createSignal("");
  let panel!: HTMLDivElement;
  const close = () => props.onClose();
  const closeBeforeLeaving = ({ target }: MouseEvent) => {
    if (target instanceof Element && target.closest("a")) flush(close);
  };
  onSettled(() => {
    panel.addEventListener("click", closeBeforeLeaving);
    return onArrival(close);
  });

  const inLevel = (level: Notice["level"]) =>
    notices().lines.filter((notice) => notice.level === level);

  const change = (projects: string[], words: string) => {
    kept.setMuted(projects);
    setSaid(words);
    panel.focus({ preventScroll: true });
  };
  const mute = (project: string) =>
    change([...new Set([...kept.muted(), project])], `The results of ${project} are muted.`);
  const unmute = (project: string) =>
    change(
      kept.muted().filter((one) => one !== project),
      `The results of ${project} show again.`,
    );

  return (
    <div class="notifications" tabindex="-1" ref={panel}>
      <p class="unseen" role="status">
        {said()}
      </p>
      <Show when={inLevel("needs-you").length === 0}>
        <div class="notice">
          <StatusMark state="works" word="Nothing needs you" />
          <p>You are told here when something does.</p>
        </div>
      </Show>
      <For each={groups}>
        {({ level, title }) => (
          <Show when={inLevel(level).length > 0}>
            <Section title={`${title} (${inLevel(level).length})`}>
              <For each={inLevel(level)} keyed={idOf}>
                {(notice) => (
                  <Notification
                    title={notice().title}
                    detail={notice().text || `In ${notice().project}`}
                    status={statusOf(notice(), changes())}
                    action={{ label: notice().button, href: hrefOf(notice()) }}
                    more={
                      level === "needs-you"
                        ? []
                        : [
                            {
                              label: `Mute the results of ${notice().project}`,
                              icon: "moon",
                              onPress: () => mute(notice().project),
                            },
                          ]
                    }
                  />
                )}
              </For>
            </Section>
          </Show>
        )}
      </For>
      <Show when={kept.muted().length > 0}>
        <Section
          title="Muted"
          detail="You do not see the results of these projects here, nor what is for later. What needs you still shows."
        >
          <ul>
            <For each={kept.muted()}>
              {(project) => (
                <li>
                  <TextButton icon="bell" onPress={() => unmute(project)}>
                    Show the results of {project} again
                  </TextButton>
                </li>
              )}
            </For>
          </ul>
        </Section>
      </Show>
    </div>
  );
}
