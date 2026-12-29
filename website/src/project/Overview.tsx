import type { ProjectSeen } from "@atrium/core";
import { For, Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { StoppedChange } from "../change/StoppedChange.tsx";
import { TextButton } from "../components/Button.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { WaitingSection } from "../components/WaitingSection.tsx";
import { hrefs } from "../router.ts";
import { Column, Columns } from "../shell/Page.tsx";
import { cannotRead, isUnread, waitingIn, waitingInWords } from "../states.ts";
import { costs, holds, isCounted, isGone, isThere, partsOf } from "../things.ts";
import { count, list, onPlace } from "../words.ts";
import { openAddresses } from "./addresses.ts";
import { Empty, isEmpty } from "./Empty.tsx";
import { PartlyRead } from "./PartlyRead.tsx";
import { RetiredCard } from "./Retired.tsx";
import { stoppedIn } from "./state.ts";
import "./Overview.css";

function Addresses(props: { project: ProjectSeen }) {
  return (
    <Show when={openAddresses(props.project).length > 0}>
      <ul class="addresses" aria-label="Endpoints">
        <For each={openAddresses(props.project)} keyed={({ address }) => address}>
          {(endpoint) => (
            <li>
              <TextButton
                icon="globe"
                href={hrefs.endpoint(props.project.name, endpoint().address)}
              >
                {endpoint().address}
              </TextButton>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}

const places = (project: ProjectSeen) => {
  if (isGone(project)) return "Nothing of it runs";
  const found = new Set(
    partsOf(project)
      .filter(isThere)
      .map(({ runs }) => onPlace(runs)),
  );
  return found.size > 0 ? `Runs ${list([...found])}` : `It would run ${onPlace(project.runs)}`;
};

function costliest(project: ProjectSeen) {
  if (project.cost === 0) {
    return project.partlyRead ? "It can cost more" : "Nothing of it costs anything";
  }
  const [first] = partsOf(project)
    .filter(isCounted)
    .toSorted((one, other) => other.cost - one.cost);
  return first ? `Most goes to ${first.name}` : "";
}

function waitingWords(project: ProjectSeen) {
  const waiting = waitingIn([project]);
  if (waiting.length === 0) return isUnread([project]) ? "Not known now" : "No change waits";
  return count(waiting.length, "change waits", "changes wait");
}

const waitingDetail = (project: ProjectSeen) =>
  isUnread([project]) ? cannotRead : waitingInWords(waitingIn([project])) || "See what changed";

export function Overview(props: { project: ProjectSeen }) {
  const atrium = useAtrium();
  const name = () => props.project.name;
  return (
    <div class="overview">
      <Addresses project={props.project} />
      <Columns>
        <Column>
          <RetiredCard project={props.project} />
          <PartlyRead project={props.project} />
          <For each={stoppedIn(atrium, props.project)} keyed={({ id }) => id}>
            {(run) => <StoppedChange run={run()} />}
          </For>
          <Show when={!isEmpty(props.project)} fallback={<Empty project={props.project} />}>
            <Rows>
              <Row
                icon="package"
                title={holds(props.project)}
                detail={places(props.project)}
                href={hrefs.project(name(), "components")}
              />
              <Row
                icon="wallet"
                title={costs(props.project)}
                detail={costliest(props.project)}
                href={hrefs.project(name(), "cost")}
              />
              <Row
                icon="git-pull-request"
                title={waitingWords(props.project)}
                detail={waitingDetail(props.project)}
                href={hrefs.project(name(), "changes")}
              />
            </Rows>
          </Show>
        </Column>
        <Show when={!props.project.retired && !isEmpty(props.project)}>
          <div class="only-wide">
            <WaitingSection
              title="Waiting"
              projects={[props.project]}
              from={name()}
              allHref={hrefs.project(name(), "changes")}
            />
          </div>
        </Show>
      </Columns>
    </div>
  );
}
