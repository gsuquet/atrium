import { Show } from "solid-js";
import { expect, it } from "vitest";
import { find, open, pressable, texts } from "../testing.ts";
import { AgentNote } from "./AgentNote.tsx";
import { Card } from "./Card.tsx";
import { Facts, Numbers } from "./Facts.tsx";
import { Plane } from "./Plane.tsx";
import { Row, Rows } from "./Row.tsx";
import { StatusMark } from "./StatusMark.tsx";
import { ToolLogo } from "./ToolLogo.tsx";

it("says a state with a shape and a word", () => {
  const root = open(() => <StatusMark state="slow" word="Since 08:00" />);
  expect(root.textContent).toBe("Since 08:00");
  expect(find(root, "svg").getAttribute("aria-hidden")).toBe("true");
});

it("shows the logo of a tool, or an icon when there is none", () => {
  const root = open(() => (
    <>
      <ToolLogo tool="argo-cd" />
      <ToolLogo tool="external-secrets" />
    </>
  ));
  expect(texts(root, "img, svg")).toHaveLength(2);
  expect(find(root, "img").getAttribute("src")).toBe("/tools/argo-cd.svg");
  expect(find(root, "img").getAttribute("alt")).toBe("");
});

it("opens a page from a row", () => {
  const root = open(() => (
    <Rows>
      <Row
        title="orders"
        detail="Service"
        icon="package"
        status={{ state: "slow", word: "Slow" }}
        href="/orders"
      />
      <Row title="Put it live" detail="For everybody" icon="play" end="2 min" href="/live" />
    </Rows>
  ));
  expect(texts(root, "li")).toEqual(["ordersServiceSlow", "Put it liveFor everybody2 min"]);
  expect(pressable(root, "ordersServiceSlow").getAttribute("href")).toBe("/orders");
});

it("puts one thing to look at on a card", () => {
  const root = open(() => (
    <Card
      title="orders is slow"
      status={{ state: "slow", word: "Since 08:00" }}
      actions={<a href="/why">Find out why</a>}
    >
      An answer takes 261 ms.
    </Card>
  ));
  expect(find(root, "h2").textContent).toBe("orders is slow");
  expect(root.textContent).toBe("Since 08:00orders is slowAn answer takes 261 ms.Find out why");
});

it("reads facts one by one, and numbers at a look", () => {
  const root = open(() => (
    <>
      <Facts facts={[{ name: "Runs on", value: "Cloudflare" }]} />
      <Numbers numbers={[{ value: "412 orders", detail: "yesterday" }]} />
    </>
  ));
  expect(texts(root, "dt, dd")).toEqual(["Runs on", "Cloudflare"]);
  expect(texts(root, "li")).toEqual(["412 ordersyesterday"]);
});

it("says who adds a guess", () => {
  const root = open(() => (
    <AgentNote
      title="Each order probably asks the database twice"
      action={{ label: "Try 2.8.2 on Test", href: "/deploy" }}
    >
      2.8.2 reads it once.
    </AgentNote>
  ));
  expect(root.textContent).toBe(
    "An agent addsEach order probably asks the database twice2.8.2 reads it once.Try 2.8.2 on Test",
  );
});

it("shows what runs on a cluster, and what is not there yet", () => {
  const root = open(() => (
    <Plane
      title="Add-ons"
      detail="Software the projects need"
      tone="azure"
      boxes={[
        {
          name: "cilium",
          detail: "1.18.5",
          status: { state: "ready", word: "Update ready" },
          href: "/cilium",
        },
        { name: "VolSync", detail: "Not in place yet", href: "/volsync" },
      ]}
    />
  ));
  expect(find(root, "h3").textContent).toBe("Add-ons");
  expect(texts(root, "li")).toEqual(["cilium1.18.5, Update ready", "VolSyncNot in place yet"]);
  expect(texts(root, ".missing")).toEqual(["VolSyncNot in place yet"]);
});

it("draws no line for a row that is not there", () => {
  const root = open(() => (
    <Rows>
      <Show when={false}>
        <Row title="orders" detail="Service" icon="package" href="/orders" />
      </Show>
      {false}
      <Row title="mailer" detail="Service" icon="package" href="/mailer" />
    </Rows>
  ));
  expect(texts(root, "li")).toEqual(["mailerService"]);
});

it("makes what is on a card once", () => {
  let made = 0;
  const Part = () => {
    made += 1;
    return <span>part</span>;
  };
  open(() => (
    <Card title="shop" status={{ state: "works", word: "Works" }} actions={<Part />}>
      <Part />
    </Card>
  ));
  expect(made).toBe(2);
});

it("shows the word when a box of a plane needs one, and always says it", () => {
  const root = open(() => (
    <Plane
      title="Add-ons"
      detail="Software"
      tone="sky"
      boxes={[
        { name: "a", detail: "1", status: { state: "works", word: "Works" }, href: "/a" },
        { name: "b", detail: "2", status: { state: "failed", word: "Failed" }, href: "/b" },
      ]}
    />
  ));
  expect(texts(root, "li")).toEqual(["a1, Works", "b2, Failed"]);
  expect(texts(root, ".unseen")).toEqual([", Works"]);
});
