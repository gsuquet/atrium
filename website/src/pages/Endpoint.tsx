import type { EndpointSeen, ProjectSeen, Run } from "@atrium/core";
import { createMemo, Match, Show, Switch } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { Facts } from "../components/Facts.tsx";
import { Row, Rows } from "../components/Row.tsx";
import type { Status } from "../components/StatusMark.tsx";
import { ChangeRows } from "../part/ChangeRows.tsx";
import { Details } from "../part/Details.tsx";
import { NotFound } from "../part/NotFound.tsx";
import { Now } from "../part/Now.tsx";
import { OpenIt } from "../part/OpenIt.tsx";
import { changesOf, onPlace, otherThanCurrent, statusOf } from "../part/things.ts";
import { hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Column, Columns, Page, Section } from "../shell/Page.tsx";
import { iconOfType, retired } from "../states.ts";
import { audienceWords } from "../words.ts";

const closed: Status = { state: "not-yet", word: "Closed" };

const statusNow = (changes: readonly Run[], isClosed: boolean) => {
  const status = statusOf(changes, false);
  return isClosed && status?.state !== "running" ? closed : status;
};

function Found(props: { project: ProjectSeen; endpoint: EndpointSeen }) {
  const { changes: runs } = useAtrium();
  const changes = createMemo(() => changesOf(runs(), props.project.name, props.endpoint.address));
  const component = () => props.project.components.find(({ name }) => name === props.endpoint.to);
  const gone = () => [props.project, component()].find((one) => one?.retired !== undefined)?.name;
  const isClosed = () => props.endpoint.openTo === "nobody";
  const may = () => props.project.may !== "look";
  const people = () => audienceWords(props.endpoint.openTo, props.project.owner);
  return (
    <Page
      title={props.endpoint.address}
      back={{ label: props.project.name, href: hrefs.project(props.project.name) }}
      icon="globe"
      status={statusNow(changes(), isClosed())}
      lead={`Endpoint of ${props.endpoint.to}, in ${props.project.name}`}
    >
      <Columns>
        <Column>
          <Now changes={changes()} />
          <Switch
            fallback={
              <>
                <OpenIt address={props.endpoint.address} />
                <Show when={!may()}>
                  <Facts facts={[{ name: "Who can open it", value: people() }]} />
                </Show>
              </>
            }
          >
            <Match when={gone()}>
              {(name) => (
                <Card title={`${name()} is retired`} status={retired}>
                  Nothing answers at this address now.
                </Card>
              )}
            </Match>
            <Match when={isClosed()}>
              <Card
                title="Nobody can open it"
                status={closed}
                actions={
                  <Show when={may()}>
                    <Button
                      kind="quiet"
                      href={hrefs.path({
                        path: "endpoint",
                        answers: { what: props.endpoint.to, name: props.endpoint.address },
                      })}
                    >
                      Open this address again
                    </Button>
                  </Show>
                }
              >
                This address is closed. {props.endpoint.to} stays as it is.
              </Card>
            </Match>
          </Switch>
          <Rows>
            <Show when={may() && !isClosed() && !gone()}>
              <Row
                icon="shield"
                title={`${people()} can open it`}
                detail="Change who can reach it"
                href={hrefs.path({ path: "reach", answers: { what: props.endpoint.address } })}
              />
            </Show>
            <Row
              icon={iconOfType(component()?.type ?? "web-app")}
              title={`It leads to ${props.endpoint.to}`}
              detail={leadsTo(component())}
              href={hrefs.component(props.project.name, props.endpoint.to)}
            />
          </Rows>
        </Column>
        <Column>
          <Show when={otherThanCurrent(changes()).length > 0}>
            <Section title="Changes">
              <ChangeRows changes={otherThanCurrent(changes())} />
            </Section>
          </Show>
          <Details path={props.endpoint.path} />
        </Column>
      </Columns>
    </Page>
  );
}

const leadsTo = (component?: ProjectSeen["components"][number]) =>
  component ? `${component.typeName}, ${onPlace(component.runs)}` : "Atrium cannot read its file";

export function Endpoint(props: PageProps) {
  const { projects } = useAtrium();
  const found = createMemo(() => {
    const project = projects().projects.find(({ name }) => name === props.params.project);
    const endpoint = project?.endpoints.find(({ address }) => address === props.params.address);
    return project && endpoint && { project, endpoint };
  });
  return (
    <Show
      when={found()}
      fallback={
        <NotFound
          project={props.params.project ?? ""}
          kind="endpoints"
          name={props.params.address ?? ""}
        />
      }
    >
      {(one) => <Found project={one().project} endpoint={one().endpoint} />}
    </Show>
  );
}
