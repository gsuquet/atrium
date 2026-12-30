import type { ProjectSeen } from "@atrium/core";
import { createMemo, Show } from "solid-js";
import { Section } from "../shell/Page.tsx";
import { cannotRead, isUnread, rowOfWaiting, waitingIn, waitingInWords } from "../states.ts";
import { WaitingChanges } from "./WaitingChanges.tsx";

export function WaitingSection(props: {
  title: string;
  projects: readonly ProjectSeen[];
  from?: string;
  allHref: string;
}) {
  const waiting = createMemo(() => waitingIn(props.projects));
  const unread = () => isUnread(props.projects);
  return (
    <Section title={props.title} detail={waitingInWords(waiting())}>
      <Show when={unread()}>
        <p>{cannotRead}</p>
      </Show>
      <Show when={waiting().length > 0 || !unread()}>
        <WaitingChanges
          changes={waiting().map((one) => rowOfWaiting(one, props.from))}
          total={waiting().length}
          allHref={props.allHref}
        />
      </Show>
    </Section>
  );
}
