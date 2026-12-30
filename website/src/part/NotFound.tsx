import { Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Card } from "../components/Card.tsx";
import { hrefs } from "../router.ts";
import { Page } from "../shell/Page.tsx";
import { NothingHere } from "../shell/Problem.tsx";
import { mistake } from "../states.ts";
import { sentence } from "../words.ts";

export function NotFound(props: {
  project: string;
  kind: "components" | "resources" | "endpoints";
  name: string;
}) {
  const { projects } = useAtrium();
  const fault = () =>
    projects().faults.find(
      ({ project, path }) =>
        project === props.project &&
        (path.endsWith(`/${props.kind}/${props.name}.yaml`) || path.endsWith("/project.yaml")),
    );
  return (
    <Show when={fault()} fallback={<NothingHere what={props.name} />}>
      {(found) => (
        <Page
          title={props.name}
          back={{ label: props.project, href: hrefs.project(props.project) }}
        >
          <Card title="Its file has a mistake" status={mistake}>
            {found().path}: {sentence(found().text)} Correct it in Git, and Atrium shows it again.
          </Card>
        </Page>
      )}
    </Show>
  );
}
