import { createEffect, createSignal, type Element } from "solid-js";
import { AgentNote } from "../components/AgentNote.tsx";
import { Bell } from "../components/Bell.tsx";
import { Actions, Button, TextButton } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { Command } from "../components/Command.tsx";
import { Facts, Numbers } from "../components/Facts.tsx";
import { Icon } from "../components/Icon.tsx";
import { Offline, Result, Skeleton, Warning } from "../components/Message.tsx";
import { Navigation } from "../components/Navigation.tsx";
import { Notification } from "../components/Notification.tsx";
import { PathSteps } from "../components/PathSteps.tsx";
import { Plane } from "../components/Plane.tsx";
import { Preview } from "../components/Preview.tsx";
import { ProjectCard } from "../components/ProjectCard.tsx";
import { ProjectMap } from "../components/ProjectMap.tsx";
import {
  OneAnswer,
  SecretQuestion,
  SeveralAnswers,
  TextQuestion,
} from "../components/Question.tsx";
import { Row, Rows } from "../components/Row.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { PathStack, VersionStack } from "../components/Stack.tsx";
import { Stages } from "../components/Stages.tsx";
import { StatusMark } from "../components/StatusMark.tsx";
import { Switch } from "../components/Switch.tsx";
import { Tabs } from "../components/Tabs.tsx";
import { ToolLogo } from "../components/ToolLogo.tsx";
import { WaitingChanges } from "../components/WaitingChanges.tsx";
import { WhereItRuns } from "../components/WhereItRuns.tsx";
import "./Gallery.css";

const here = "#";
const nothing = () => {};
const works = { state: "works", word: "Works" } as const;
const slow = { state: "slow", word: "Slow" } as const;
const failed = { state: "failed", word: "Failed" } as const;

function Component(props: { name: string; one?: boolean; children: Element }) {
  return (
    <section class="component">
      <h2>{props.name}</h2>
      <div class={["examples", { one: props.one }]}>{props.children}</div>
    </section>
  );
}

function Example(props: { name: string; children: Element }) {
  return (
    <div class="example">
      <small>{props.name}</small>
      {props.children}
    </div>
  );
}

function Theme() {
  const [theme, setTheme] = createSignal<"As the device" | "Light" | "Dark">("As the device");
  createEffect(theme, (chosen) => {
    document.documentElement.style.colorScheme =
      chosen === "As the device" ? "" : chosen.toLowerCase();
  });
  return (
    <Switch
      label="Light or dark"
      choices={["As the device", "Light", "Dark"] as const}
      chosen={theme()}
      onChoose={setTheme}
    />
  );
}

function Buttons() {
  return (
    <Component name="Button">
      <Example name="The next step">
        <Button href={here}>Check it</Button>
      </Example>
      <Example name="Something else">
        <Button kind="quiet" onPress={nothing}>
          Tell people
        </Button>
      </Example>
      <Example name="Cannot be undone by itself">
        <Button kind="danger" onPress={nothing}>
          Retire shop
        </Button>
      </Example>
      <Example name="Off">
        <Button off onPress={nothing}>
          Check it
        </Button>
      </Example>
      <Example name="In a list or a text">
        <TextButton href={here}>All 15 paths</TextButton>
      </Example>
      <Example name="With an icon">
        <TextButton icon="package-plus" onPress={nothing}>
          Add
        </TextButton>
      </Example>
      <Example name="Back to where you were">
        <TextButton icon="arrow-left" href={here}>
          Back to Projects
        </TextButton>
      </Example>
    </Component>
  );
}

function Switches() {
  const [view, setView] = createSignal<"Infrastructure" | "Add-ons" | "Types">("Add-ons");
  return (
    <Component name="Switch">
      <Example name="Views of a page">
        <Switch
          label="Views"
          choices={["Infrastructure", "Add-ons", "Types"]}
          chosen={view()}
          onChoose={setView}
        />
      </Example>
    </Component>
  );
}

function Questions() {
  const [name, setName] = createSignal("My Photos!!");
  const [who, setWho] = createSignal("People I choose");
  const [used, setUsed] = createSignal(["orders"]);
  const [secret, setSecret] = createSignal("example");
  return (
    <Component name="Question">
      <TextQuestion
        label="Name"
        value={name()}
        onAnswer={setName}
        hint="Small letters, numbers and dashes."
        mistake={
          /^[a-z0-9-]+$/.test(name())
            ? undefined
            : "Use small letters, numbers and dashes. Try my-photos."
        }
      />
      <OneAnswer
        label="Who can open it"
        options={["Only me", "People I choose", "Everyone"]}
        value={who()}
        onAnswer={setWho}
        hint="They sign in, from anywhere."
      />
      <SeveralAnswers
        label="Which components use it"
        options={["orders", "mailer", "cleanup"]}
        values={used()}
        onAnswer={setUsed}
      />
      <SecretQuestion
        label="Value on Live"
        value={secret()}
        onAnswer={setSecret}
        hint="Once saved, nobody can read it here again."
      />
      <OneAnswer label="Runs on" options={["Cloudflare"]} value="Cloudflare" onAnswer={nothing} />
    </Component>
  );
}

function RunsOn() {
  const [chosen, setChosen] = createSignal("Cloudflare");
  return (
    <Component name="Where it runs">
      <Example name="Atrium suggests, press another one to change it">
        <WhereItRuns
          suggested={{
            name: "Cloudflare",
            why: "The cheapest that everyone can reach",
            cost: "€0",
          }}
          others={[
            { name: "Google Cloud", cost: "About €4 a month" },
            { name: "At home", cost: "€0, but it stops when your internet does" },
          ]}
          impossible={[]}
          chosen={chosen()}
          onChoose={setChosen}
        />
      </Example>
      <Example name="Only one works">
        <WhereItRuns
          suggested={{ name: "At home", why: "Only your home can reach your devices", cost: "€0" }}
          others={[]}
          impossible={[
            { name: "Google Cloud", why: "It cannot reach devices at home" },
            { name: "Cloudflare", why: "It cannot reach devices at home" },
          ]}
          chosen="At home"
          onChoose={nothing}
        />
      </Example>
    </Component>
  );
}

const projectTabs = [
  { name: "Overview" },
  { name: "Health", needsALook: true },
  { name: "Components" },
  { name: "Map" },
  { name: "Cost", needsALook: true },
  { name: "Changes" },
  { name: "Settings" },
] as const;

function ProjectTabs() {
  const [tab, setTab] = createSignal<(typeof projectTabs)[number]["name"]>("Overview");
  const [empty, setEmpty] = createSignal<"Overview" | "Settings">("Overview");
  return (
    <Component name="Tabs" one>
      <div>
        <Tabs label="shop" tabs={projectTabs} chosen={tab()} onChoose={setTab}>
          <p>The page {tab()}</p>
        </Tabs>
        <Tabs
          label="garden, an empty project"
          tabs={[{ name: "Overview" }, { name: "Settings" }]}
          chosen={empty()}
          onChoose={setEmpty}
        >
          <p>The page {empty()}</p>
        </Tabs>
      </div>
    </Component>
  );
}

function Stacks() {
  return (
    <Component name="Stack">
      <Example name="What you do most, on Home">
        <PathStack
          layers={[
            { title: "Add a component", icon: "package-plus", href: here },
            { title: "Deploy a version", icon: "rocket", href: here },
            { title: "Start a project", icon: "folder-plus", href: here },
          ]}
        />
      </Example>
      <Example name="Versions of a component">
        <VersionStack
          layers={[
            { title: "Test", detail: "1.3.1", status: works },
            {
              title: "Live",
              detail: "1.3.0",
              status: works,
              actions: [
                { label: "Go back", onPress: nothing },
                { label: "What changed", href: here },
              ],
            },
          ]}
        />
      </Example>
      <Example name="Where an add-on runs">
        <VersionStack
          layers={[
            { title: "1.18.6", detail: "kind-loc-01", status: works },
            {
              title: "1.18.5",
              detail: "kind-loc-02, gke-eu-01",
              status: { state: "ready", word: "Behind" },
            },
          ]}
        />
      </Example>
    </Component>
  );
}

function RowExamples() {
  return (
    <Component name="Row">
      <Example name="A path">
        <Row
          icon="play"
          title="Put it live"
          detail="What works on Test, for everybody"
          end="2 min"
          href={here}
        />
      </Example>
      <Example name="A component">
        <Row icon="package" title="orders" detail="Service" status={slow} href={here} />
      </Example>
      <Example name="An add-on">
        <Row
          tool="argo-cd"
          title="argo-cd"
          detail="For every path that changes something"
          status={works}
          href={here}
        />
      </Example>
    </Component>
  );
}

function Sheets() {
  const [open, setOpen] = createSignal<"" | "sheet" | "panel">("");
  const close = () => setOpen("");
  return (
    <Component name="Sheet and panel">
      <Example name="A short choice">
        <Button kind="quiet" onPress={() => setOpen("sheet")}>
          Add to shop
        </Button>
        <Sheet title="Add to shop" open={open() === "sheet"} onClose={close}>
          <Rows>
            <Row icon="package-plus" title="Add a component" detail="A website" href={here} />
            <Row icon="database" title="Add a resource" detail="A database" href={here} />
            <Row icon="globe" title="Open an endpoint" detail="An address" href={here} />
          </Rows>
        </Sheet>
      </Example>
      <Example name="Notifications">
        <Button kind="quiet" onPress={() => setOpen("panel")}>
          Open the notifications
        </Button>
        <Sheet title="Notifications" panel open={open() === "panel"} onClose={close}>
          <Skeleton />
        </Sheet>
      </Example>
    </Component>
  );
}

function Bells() {
  return (
    <Component name="Bell">
      <Example name="Three need you">
        <Bell needYou={3} somethingNew onPress={nothing} />
      </Example>
      <Example name="Something new, nothing needs you">
        <Bell needYou={0} somethingNew onPress={nothing} />
      </Example>
      <Example name="Nothing new">
        <Bell needYou={0} somethingNew={false} onPress={nothing} />
      </Example>
    </Component>
  );
}

function Notifications() {
  return (
    <Component name="Notification">
      <Example name="Needs you">
        <Notification
          title="external-secrets has failed on kind-loc-02"
          detail="Nobody can add a secret at home."
          status={{ state: "failed", word: "Since 23 December" }}
          aboutThePlatform
          action={{ label: "Find out why", href: here }}
          more={[
            { label: "Remind me tomorrow", icon: "clock", onPress: nothing },
            { label: "Mute external-secrets", icon: "moon", onPress: nothing },
          ]}
        />
      </Example>
      <Example name="Your result">
        <Notification
          title="mailer 1.3.1 is live"
          detail="You started this."
          status={{ state: "works", word: "Just now" }}
          action={{ label: "See it", href: here }}
          more={[{ label: "Archive", icon: "archive", onPress: nothing }]}
        />
      </Example>
      <Example name="For later">
        <Notification
          title="3 changes are ready to go live"
          detail="They work on Test."
          status={{ state: "ready", word: "Since yesterday" }}
          action={{ label: "Promote it", href: here }}
          more={[{ label: "Remind me tomorrow", icon: "clock", onPress: nothing }]}
        />
      </Example>
    </Component>
  );
}

function Agents() {
  return (
    <Component name="What an agent adds">
      <Example name="On a card">
        <AgentNote>Each order probably asks the database twice.</AgentNote>
      </Example>
      <Example name="On Find out why">
        <AgentNote
          title="Each order probably asks the database twice"
          action={{ label: "Try 2.8.2 on Test", href: here }}
        >
          2.8.1 reads the stock for each order. 2.8.2 reads it once, so it should be fast again.
        </AgentNote>
      </Example>
    </Component>
  );
}

function Changes() {
  return (
    <Component name="Waiting changes">
      <WaitingChanges
        allHref={here}
        changes={[
          {
            title: "gift-cards",
            detail: "storefront, by Lea",
            icon: "globe",
            status: { state: "works", word: "Ready" },
            href: here,
          },
          {
            title: "dark-menu",
            detail: "storefront, by Lea",
            icon: "globe",
            status: { state: "failed", word: "Stopped" },
            href: here,
          },
          {
            title: "Show what is in stock",
            detail: "orders, by Lea",
            icon: "arrow-up-from-line",
            status: { state: "running", word: "Checking" },
            href: here,
          },
          {
            title: "3 updates",
            detail: "infra, by Renovate",
            icon: "refresh-cw",
            status: { state: "ready", word: "Ready" },
            href: here,
          },
        ]}
        total={4}
      />
    </Component>
  );
}

function Previews() {
  return (
    <Component name="Preview">
      <Example name="Ready">
        <Preview
          branch="gift-cards"
          detail="Gift cards, and 3 fixes"
          address="gift-cards.storefront.example.com"
          status={{ state: "works", word: "Ready" }}
          action={{ label: "Put it live", href: here }}
          change={{ number: 52, href: here }}
        />
      </Example>
      <Example name="Not ready">
        <Preview
          branch="dark-menu"
          detail="A menu for dark mode"
          address="dark-menu.storefront.example.com"
          status={{ state: "failed", word: "A check failed" }}
          action={{ label: "See the check", href: here }}
          change={{ number: 54, href: here }}
        />
      </Example>
    </Component>
  );
}

function Cards() {
  return (
    <Component name="Card">
      <Example name="One thing to look at">
        <Card
          title="orders is slow since 2.8.1 went live"
          status={{ state: "slow", word: "Since 08:00" }}
          actions={
            <>
              <Button href={here}>Go back to 2.8.0</Button>
              <Button kind="quiet" href={here}>
                Find out why
              </Button>
            </>
          }
        >
          An answer takes 261 ms, it was 140 ms before.
        </Card>
      </Example>
      <Example name="Not possible right now">
        <Card
          title="This is above your limit"
          status={{ state: "slow", word: "Stops here" }}
          actions={<Button onPress={nothing}>Ask for €40</Button>}
        >
          shop may cost €25 a month, and this needs €40.
        </Card>
      </Example>
      <Example name="A result">
        <Card title="garden is ready" status={{ state: "works", word: "Done" }} result />
      </Example>
      <Example name="A project">
        <ProjectCard
          name="shop"
          href={here}
          icon="store"
          detail="orders, since 2.8.1 went live."
          status={slow}
          numbers={[
            { icon: "eye", value: "8,240", detail: "visits yesterday" },
            {
              icon: "wallet",
              value: "€22",
              detail: "of €25 a month",
              percentUsed: 88,
              nearLimit: true,
            },
            { icon: "google-cloud", value: "Google Cloud", detail: "Public" },
          ]}
        />
      </Example>
      <Example name="A project that failed">
        <ProjectCard
          name="smart-home"
          href={here}
          icon="house"
          detail="Nobody can reach it."
          status={failed}
          numbers={[
            { icon: "eye", value: "12", detail: "visits yesterday" },
            { icon: "wallet", value: "€2", detail: "of €10 a month", percentUsed: 20 },
            { icon: "house", value: "At home", detail: "Only at home" },
          ]}
        />
      </Example>
      <Example name="A project that works">
        <ProjectCard
          name="blog"
          href={here}
          icon="notebook-pen"
          detail="A website"
          status={works}
          numbers={[
            { icon: "eye", value: "310", detail: "visits yesterday" },
            { icon: "wallet", value: "€0", detail: "this month" },
            { icon: "cloudflare", value: "Cloudflare", detail: "Public" },
          ]}
        />
      </Example>
    </Component>
  );
}

function Messages() {
  const [text, setText] = createSignal<string>();
  return (
    <Component name="Messages">
      <Example name="A result, when you are on another page">
        <Button kind="quiet" onPress={() => setText("mailer 1.3.1 is live")}>
          Finish the deployment
        </Button>
        <Result
          text={text()}
          action={{ label: "See it", href: here }}
          onClose={() => setText(undefined)}
        />
      </Example>
      <Example name="Before something risky">
        <Warning>shop.example.com stops for everyone on the internet.</Warning>
      </Example>
      <Example name="Without a connection">
        <Offline since="09:12" />
      </Example>
      <Example name="While it loads">
        <Skeleton />
      </Example>
    </Component>
  );
}

function Statuses() {
  return (
    <Component name="Status mark">
      <Actions>
        <StatusMark {...works} />
        <StatusMark {...slow} />
        <StatusMark {...failed} />
        <StatusMark state="ready" word="Ready" />
        <StatusMark state="running" word="2 min left" />
        <StatusMark state="not-yet" word="Not yet" />
      </Actions>
    </Component>
  );
}

function OnAPath() {
  return (
    <Component name="On a path">
      <Example name="Where you are">
        <PathSteps at="ask" />
        <PathSteps at="check" />
        <PathSteps at="follow" />
        <PathSteps at="done" />
      </Example>
      <Example name="It stopped">
        <Stages
          stages={[
            { title: "Your change is saved", status: { state: "works", word: "Done" } },
            { title: "1.3.1 starts on Live", status: { state: "works", word: "Done" } },
            { title: "mailer answers", status: { state: "failed", word: "Stopped here" } },
            {
              title: "Atrium watches it for 5 minutes",
              status: { state: "not-yet", word: "Not started" },
            },
          ]}
        />
      </Example>
      <Example name="Command">
        <Command>mise run cluster:up kind-loc-02</Command>
      </Example>
    </Component>
  );
}

function FactsAndNumbers() {
  return (
    <Component name="Facts and numbers">
      <Facts
        facts={[
          { name: "New project", value: "garden" },
          { name: "Runs on", value: "Cloudflare" },
          { name: "Cost", value: "€0 while it is empty" },
        ]}
      />
      <Numbers
        numbers={[
          { value: "412 orders", detail: "yesterday" },
          { value: "261 ms", detail: "to answer" },
          { value: "€9", detail: "this month" },
        ]}
      />
    </Component>
  );
}

function Maps() {
  return (
    <Component name="Project map" one>
      <ProjectMap
        title="The project shop, on Google Cloud"
        moreHref={here}
        addresses={[
          {
            id: "shop.example.com",
            name: "shop.example.com",
            detail: "The internet",
            icon: "globe",
            href: here,
          },
        ]}
        columns={[
          [
            {
              id: "storefront",
              name: "storefront",
              detail: "Web app, on Cloudflare",
              icon: "globe",
              status: works,
              href: here,
            },
          ],
          [
            {
              id: "orders",
              name: "orders",
              detail: "Service",
              icon: "package",
              status: slow,
              href: here,
            },
            {
              id: "mailer",
              name: "mailer",
              detail: "Background job",
              icon: "package",
              status: works,
              href: here,
            },
            {
              id: "cleanup",
              name: "cleanup",
              detail: "Scheduled task",
              icon: "clock",
              status: works,
              href: here,
            },
          ],
          [
            {
              id: "orders-db",
              name: "orders-db",
              detail: "Database",
              icon: "database",
              status: works,
              href: here,
            },
          ],
        ]}
        links={[
          { from: "shop.example.com", to: "storefront" },
          { from: "storefront", to: "orders" },
          { from: "orders", to: "orders-db" },
          { from: "storefront", to: "orders-db" },
          { from: "mailer", to: "orders-db" },
          { from: "cleanup", to: "orders-db" },
        ]}
      />
      <ProjectMap
        title="The project warehouse, at home"
        moreHref={here}
        addresses={[]}
        columns={[
          [
            {
              id: "scanner",
              name: "scanner",
              detail: "Service",
              icon: "package",
              status: works,
              href: here,
            },
            {
              id: "labels",
              name: "labels",
              detail: "Service",
              icon: "package",
              status: works,
              href: here,
            },
          ],
          [
            {
              id: "stock",
              name: "stock",
              detail: "Service",
              icon: "package",
              status: works,
              href: here,
            },
            {
              id: "returns",
              name: "returns",
              detail: "Service",
              icon: "package",
              status: works,
              href: here,
            },
            {
              id: "suppliers",
              name: "suppliers",
              detail: "Service",
              icon: "package",
              status: works,
              href: here,
            },
            {
              id: "payment-reconciliation-worker",
              name: "payment-reconciliation-worker",
              detail: "Background job",
              icon: "package",
              status: failed,
              href: here,
            },
            {
              id: "reports",
              name: "reports",
              detail: "Scheduled task",
              icon: "clock",
              status: works,
              href: here,
            },
          ],
        ]}
        links={[
          { from: "scanner", to: "stock" },
          { from: "labels", to: "returns" },
          { from: "labels", to: "payment-reconciliation-worker" },
        ]}
      />
    </Component>
  );
}

function Planes() {
  return (
    <Component name="Plane">
      <Plane
        title="Add-ons"
        detail="Software the projects need"
        tone="azure"
        boxes={[
          {
            name: "cilium",
            detail: "1.18.5",
            status: { state: "ready", word: "1.18.6 is ready" },
            href: here,
          },
          { name: "argo-cd", detail: "3.2.1", status: works, href: here },
          { name: "cert-manager", detail: "1.22.0", status: works, href: here },
          { name: "external-secrets", detail: "2.1.0", status: failed, href: here },
          { name: "VolSync", detail: "Not in place yet", href: here },
        ]}
      />
      <Plane
        title="Projects"
        detail="You see their state and cost, not their data"
        tone="sky"
        boxes={[
          { name: "shop", detail: "Public, €22 a month", status: slow, href: here },
          { name: "smart-home", detail: "Only at home, €0", status: slow, href: here },
          { name: "blog", detail: "Public, €0", status: works, href: here },
        ]}
      />
    </Component>
  );
}

function Drawings() {
  return (
    <Component name="Icon and tool logo">
      <Actions>
        <Icon name="arrow-up-from-line" size={28} />
        <Icon name="undo-2" size={28} />
        <Icon name="rocket" size={28} />
        <Icon name="users" size={28} />
        <ToolLogo tool="argo-cd" />
        <ToolLogo tool="cilium" />
        <ToolLogo tool="github-actions" />
        <ToolLogo tool="kubernetes" />
        <ToolLogo tool="renovate" />
        <ToolLogo tool="talos" />
        <ToolLogo tool="terraform" />
        <ToolLogo tool="external-secrets" />
      </Actions>
    </Component>
  );
}

export function Gallery() {
  return (
    <main class="gallery">
      <header>
        <h1>Components</h1>
        <Theme />
      </header>
      <Navigation current="Projects" runsThePlatform />
      <Buttons />
      <Switches />
      <Questions />
      <RunsOn />
      <ProjectTabs />
      <Stacks />
      <RowExamples />
      <Sheets />
      <Bells />
      <Notifications />
      <Agents />
      <Changes />
      <Previews />
      <Cards />
      <Messages />
      <Statuses />
      <OnAPath />
      <FactsAndNumbers />
      <Maps />
      <Planes />
      <Drawings />
    </main>
  );
}
