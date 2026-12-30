import type { EndpointSeen, ProjectSeen } from "@atrium/core";
import { createMemo, Match, Show, Switch } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { ChangeRows } from "../components/ChangeRows.tsx";
import { Facts } from "../components/Facts.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { Details } from "../part/Details.tsx";
import { NotFound } from "../part/NotFound.tsx";
import { Now } from "../part/Now.tsx";
import { OpenIt } from "../part/OpenIt.tsx";
import { otherThanCurrent } from "../part/things.ts";
import { RetiredCard } from "../project/Retired.tsx";
import { hrefs } from "../router.ts";
import type { PageProps } from "../routes.ts";
import { Column, Columns, Page, Section } from "../shell/Page.tsx";
import { changesOf, closed, iconOfType, statusOfEndpoint } from "../states.ts";
import { isClosed, isGone, mayAdd, openedBy, whoOpens } from "../things.ts";
import { onPlace } from "../words.ts";

function Found(props: { project: ProjectSeen; endpoint: EndpointSeen }) {
  const { changes: runs } = useAtrium();
  const changes = createMemo(() => changesOf(runs(), props.endpoint.address));
  const component = () => props.project.components.find(({ name }) => name === props.endpoint.to);
  const gone = () => [props.project, component()].some((one) => one && isGone(one));
  const closes = () => isClosed(props.endpoint);
  const mayReach = () =>
    may() && !gone() && props.endpoint.openTo !== "nobody" && component()?.retired === undefined;
  const may = () => mayAdd(props.project);
  return (
    <Page
      title={props.endpoint.address}
      back={{ label: props.project.name, href: hrefs.project(props.project.name) }}
      icon="globe"
      status={statusOfEndpoint(runs(), props.project, props.endpoint)}
      lead={`Endpoint of ${props.endpoint.to}, in ${props.project.name}`}
    >
      <Columns>
        <Column>
          <Now changes={changes()} />
          <Switch
            fallback={
              <>
                <Show when={!props.endpoint.unsettled}>
                  <OpenIt address={props.endpoint.address} />
                </Show>
                <Show when={!may()}>
                  <Facts
                    facts={[
                      {
                        name: "Who can open it",
                        value: openedBy(props.endpoint, props.project.owner),
                      },
                    ]}
                  />
                </Show>
              </>
            }
          >
            <Match when={gone()}>
              <RetiredCard
                project={props.project}
                part={component()}
                now="Nothing answers at this address now."
              />
            </Match>
            <Match when={closes()}>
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
            <Show when={mayReach()}>
              <Row
                icon="shield"
                title={whoOpens(props.endpoint, props.project.owner)}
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
