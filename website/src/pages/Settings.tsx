import { calledFirst, groupIn, type ProjectSeen, projectThing } from "@atrium/core";
import { Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Button } from "../components/Button.tsx";
import { Facts } from "../components/Facts.tsx";
import { Fold } from "../components/Fold.tsx";
import { OneProject } from "../project/OneProject.tsx";
import { RetiredCard } from "../project/Retired.tsx";
import { rights } from "../project/state.ts";
import { hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Page } from "../shell/Page.tsx";
import { costs, isKept } from "../things.ts";
import { by, list, lower, onPlace, privacyNames, upper } from "../words.ts";
import "./Settings.css";

function InGit(props: { what: string; path: string }) {
  return (
    <p>
      Atrium cannot change {props.what} yet. It is changed in Git, in <strong>{props.path}</strong>.
    </p>
  );
}

function People(props: { project: ProjectSeen }) {
  const { me } = useAtrium();
  const mark = (name: string) => (name === me().name ? `${name}, you` : calledFirst(name));
  const names = () => [props.project.owner, ...props.project.members.map(({ name }) => name)];
  const facts = () => [
    { name: mark(props.project.owner), value: "Owns it" },
    ...props.project.members.map(({ name, may }) => ({
      name: mark(name),
      value: upper(rights[may]),
    })),
  ];
  const detail = () => {
    const words = list(names().map((name) => by(name, me().name)));
    const [owner = ""] = names();
    return owner === me().name || groupIn(owner) !== undefined ? upper(words) : words;
  };
  return (
    <Fold title="People" detail={detail()}>
      <Facts facts={facts()} />
      <InGit what="who is in a project" path={props.project.path} />
    </Fold>
  );
}

function Versions(props: { project: ProjectSeen }) {
  const names = (previewed: boolean) =>
    props.project.components
      .filter((component) => isKept(component) && (component.versions !== undefined) === previewed)
      .map(({ name }) => name);
  return (
    <Show when={names(true).length > 0}>
      <Fold
        title="How versions move"
        detail="A preview for each branch, live when somebody presses"
      >
        <Facts
          facts={[
            { name: "With previews", value: list(names(true)) },
            ...(names(false).length > 0
              ? [{ name: "Changed in Git", value: list(names(false)) }]
              : []),
          ]}
        />
      </Fold>
    </Show>
  );
}

function Where(props: { project: ProjectSeen }) {
  const privacy = () => privacyNames[props.project.privacy];
  const cost = () => costs(props.project);
  return (
    <Fold
      title="Where and how much"
      detail={`${privacy()}, ${onPlace(props.project.runs)}, ${lower(cost())}`}
    >
      <Facts
        facts={[
          { name: "Privacy", value: privacy() },
          { name: "Where it runs", value: upper(onPlace(props.project.runs)) },
          { name: "Cost", value: cost() },
        ]}
      />
      <InGit what="the privacy, or where a project runs," path={props.project.path} />
    </Fold>
  );
}

function Retire(props: { project: string }) {
  return (
    <Fold title="Retire this project" detail="Everything stops, and its data is kept for a while">
      <p>You see what stops, and until when you can change your mind, before anything happens.</p>
      <div>
        <Button
          kind="danger"
          href={hrefs.path({ path: "retire", answers: { what: projectThing(props.project) } })}
        >
          Retire {props.project}
        </Button>
      </div>
    </Fold>
  );
}

export function Settings(props: PageProps) {
  return (
    <OneProject name={props.params.project ?? ""}>
      {(project) => (
        <Page
          title={`Settings of ${project().name}`}
          back={{ label: project().name, href: hrefs.project(project().name) }}
        >
          <RetiredCard project={project()} />
          <div class="folds">
            <People project={project()} />
            <Versions project={project()} />
            <Where project={project()} />
            <Show when={project().may === "own" && !project().retired}>
              <Retire project={project().name} />
            </Show>
          </div>
        </Page>
      )}
    </OneProject>
  );
}
