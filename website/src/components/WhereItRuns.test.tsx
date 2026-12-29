import { createSignal, flush } from "solid-js";
import { expect, it } from "vitest";
import { find, open, texts } from "../testing.ts";
import { WhereItRuns } from "./WhereItRuns.tsx";

const suggested = { name: "Cloudflare", why: "The cheapest that everyone can reach", cost: "€0" };
const others = [
  { name: "Google Cloud", cost: "About €4 a month" },
  { name: "At home", cost: "€0, but it stops when your internet does" },
];

function choose() {
  const [chosen, setChosen] = createSignal("Cloudflare");
  const root = open(() => (
    <WhereItRuns
      suggested={suggested}
      others={others}
      impossible={[]}
      chosen={chosen()}
      onChoose={setChosen}
    />
  ));
  return root;
}

const pressNth = (root: ParentNode, n: number) => {
  const button = find(root, `li:nth-child(${n}) button`);
  button.focus();
  button.click();
};

it("suggests one, with its reason and its cost", () => {
  const root = choose();
  expect(find(root, "[aria-live]").textContent).toBe(
    "Atrium suggestsCloudflareThe cheapest that everyone can reach. €0.",
  );
});

it("lets you take another one, and still says what it would take", async () => {
  const root = choose();
  pressNth(root, 2);
  await Promise.resolve();
  expect(find(root, "[aria-live]").textContent).toBe(
    "You choseAt homeAtrium would take Cloudflare. €0, but it stops when your internet does.",
  );
  expect(texts(root, "button")).toEqual([
    "CloudflareSuggested, €0",
    "Google CloudAbout €4 a month",
  ]);
});

it("keeps the focus on the list after a choice", async () => {
  const root = choose();
  pressNth(root, 2);
  await Promise.resolve();
  expect(document.activeElement).toBe(find(root, "li:nth-child(2) button"));
});

it("says why the others are not possible", () => {
  const root = open(() => (
    <WhereItRuns
      suggested={{ name: "At home", why: "Only your home can reach your devices", cost: "€0" }}
      others={[]}
      impossible={[{ name: "Cloudflare", why: "It cannot reach devices at home" }]}
      chosen="At home"
      onChoose={() => {}}
    />
  ));
  expect(root.querySelector("button")).toBeNull();
  expect(root.textContent).toContain("Not possibleCloudflare. It cannot reach devices at home.");
});

it("says when what you chose is not possible any more", () => {
  const root = open(() => (
    <WhereItRuns
      suggested={suggested}
      others={[]}
      impossible={[{ name: "At home", why: "It cannot serve everyone" }]}
      chosen="At home"
      onChoose={() => {}}
    />
  ));
  expect(find(root, "[aria-live]").textContent).toBe(
    "You choseAt homeIt cannot serve everyone. Choose another one.",
  );
  expect(texts(root, "button")).toEqual(["CloudflareSuggested, €0"]);
});

it("moves the focus to your choice when its button goes away", () => {
  const [chosen, setChosen] = createSignal("At home");
  const root = open(() => (
    <WhereItRuns
      suggested={suggested}
      others={[{ name: "Google Cloud", cost: "About €4 a month" }]}
      impossible={[{ name: "At home", why: "It cannot serve everyone" }]}
      chosen={chosen()}
      onChoose={setChosen}
    />
  ));
  pressNth(root, 2);
  flush();
  expect(document.activeElement?.textContent).toBe("Google Cloud");
});
