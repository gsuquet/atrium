import { createMemo, Errored, For, Loading, Show } from "solid-js";
import { api } from "../api.ts";
import { useAtrium } from "../atrium.ts";
import { Command } from "../components/Command.tsx";
import { Facts } from "../components/Facts.tsx";
import { Fold } from "../components/Fold.tsx";
import { Mistakes } from "../components/Mistakes.tsx";
import { SeveralAnswers } from "../components/Question.tsx";
import { StatusMark } from "../components/StatusMark.tsx";
import { Switch } from "../components/Switch.tsx";
import { looks } from "../kept.ts";
import { hrefs } from "../router.ts";
import { Page } from "../shell/Page.tsx";
import { count, euros, list } from "../words.ts";
import "./You.css";

function Look() {
  const { kept } = useAtrium();
  return (
    <section class="look">
      <h2>Look</h2>
      <Switch label="Look" choices={looks} chosen={kept.look()} onChoose={kept.setLook} />
    </section>
  );
}

function Muting() {
  const { kept, projects } = useAtrium();
  const names = createMemo(() =>
    [...new Set([...projects().projects.map(({ name }) => name), ...kept.muted()])].sort(),
  );
  return (
    <Fold
      title="Notifications"
      detail={kept.muted().length > 0 ? `Without ${list(kept.muted())}` : "From every project"}
    >
      <Show
        when={names().length > 0}
        fallback={<p>You have no project yet, so there is nothing to mute.</p>}
      >
        <SeveralAnswers
          label="Mute a project"
          hint="What needs you always shows, also from a muted project. This browser remembers your choice."
          options={names()}
          values={kept.muted()}
          onAnswer={kept.setMuted}
        />
      </Show>
    </Fold>
  );
}

function Use() {
  const { me, projects } = useAtrium();
  const ofProjects = () => {
    const { projects: amount, limits } = me();
    return limits ? `${amount} of ${count(limits.projects, "project")}` : count(amount, "project");
  };
  const cost = () => {
    const { cost: spent, limits } = me();
    if (spent === undefined) return "It cannot be counted";
    return `${euros(spent)}${limits ? ` of ${euros(limits.cost)}` : ""} a month`;
  };
  const mistakes = () => {
    const shown = new Set(projects().projects.map(({ name }) => name));
    return projects().faults.map(({ path, text, project }) => ({
      path,
      text,
      ...(project !== undefined && shown.has(project)
        ? { action: { label: `Open ${project}`, href: hrefs.project(project) } }
        : {}),
    }));
  };
  const detail = () => {
    if (!me().limits) return "No limit";
    return me().cost === undefined ? ofProjects() : `${ofProjects()}, ${cost()}`;
  };
  return (
    <Fold title="What you can use" detail={detail()}>
      <Facts
        facts={[
          { name: "Yours", value: ofProjects() },
          { name: "Cost", value: cost() },
        ]}
      />
      <Show when={me().cost === undefined}>
        <p>Your cost cannot be counted until each file is correct in Git.</p>
        <Mistakes mistakes={mistakes()} />
      </Show>
      <Show when={me().limits} fallback={<p>You have no limit.</p>}>
        <p>The people who run the platform decide your limits.</p>
      </Show>
    </Fold>
  );
}

function OtherWays() {
  return (
    <Fold title="Other ways to use Atrium" detail="API and CLI">
      <p>
        Everything on this website goes through the API, at <code>{location.origin}/api/v1</code>.
        Your own programs can use it too.
      </p>
      <p>
        The CLI tells which tools Atrium talks to, and whether they work. You build it from the
        repository of Atrium.
      </p>
      <Command>{`ATRIUM_URL=${location.origin} atrium status`}</Command>
    </Fold>
  );
}

function Tools() {
  const status = createMemo(() => api.status());
  return (
    <ul class="rows">
      <For each={status().ports}>
        {({ port, tool, works }) => (
          <li class="row">
            <span class="what">
              <span>
                <strong>{tool}</strong>
                <small>For {port}</small>
              </span>
            </span>
            <StatusMark state={works ? "works" : "failed"} word={works ? "Works" : "Failed"} />
          </li>
        )}
      </For>
    </ul>
  );
}

function BehindAtrium() {
  return (
    <Fold title="Behind Atrium" detail="The tools Atrium talks to, and whether they work">
      <Errored fallback={<p>Atrium could not ask its tools. Open this page again in a moment.</p>}>
        <Loading fallback={<p>Asking the tools.</p>}>
          <Tools />
        </Loading>
      </Errored>
    </Fold>
  );
}

export function You() {
  const { me } = useAtrium();
  return (
    <Page title="You" lead={`${me().name}, ${me().runsPlatform ? "runs" : "uses"} the platform`}>
      <div class="you-page">
        <Look />
        <Muting />
        <Use />
        <OtherWays />
        <BehindAtrium />
      </div>
    </Page>
  );
}
