import { Show } from "solid-js";
import { TextButton } from "../components/Button.tsx";
import { Facts } from "../components/Facts.tsx";
import { hrefs } from "../router.ts";
import { Section } from "../shell/Page.tsx";

export function Details(props: {
  path: string;
  more?: readonly { name: string; value: string }[];
  retire?: string;
}) {
  return (
    <Section title="Details">
      <Facts facts={[...(props.more ?? []), { name: "In Git", value: props.path }]} />
      <Show when={props.retire}>
        {(what) => (
          <div>
            <TextButton
              icon="archive"
              href={hrefs.path({ path: "retire", answers: { what: what() } })}
            >
              Retire {what()}
            </TextButton>
          </div>
        )}
      </Show>
    </Section>
  );
}
