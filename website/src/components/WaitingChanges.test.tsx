import { createSignal, flush } from "solid-js";
import { expect, it } from "vitest";
import { find, open, pressable, texts } from "../testing.ts";
import { WaitingChanges } from "./WaitingChanges.tsx";

const changes = (count: number) =>
  Array.from({ length: count }, (_, n) => ({
    title: `change-${n + 1}`,
    detail: "storefront, by Lea",
    icon: "globe" as const,
    status: { state: "works" as const, word: "Ready" },
    href: `/changes/${n + 1}`,
  }));

it("shows three, and where the others are", () => {
  const root = open(() => <WaitingChanges changes={changes(5)} total={7} allHref="/activity" />);
  expect(texts(root, "li")).toEqual([
    "change-1storefront, by LeaReady",
    "change-2storefront, by LeaReady",
    "change-3storefront, by LeaReady",
  ]);
  expect(pressable(root, "All 7 changes").getAttribute("href")).toBe("/activity");
});

it("sends nobody elsewhere when all are here", () => {
  const root = open(() => <WaitingChanges changes={changes(3)} total={3} allHref="/activity" />);
  expect(root.textContent).not.toContain("All 3");
});

it("says so when nothing waits", () => {
  const root = open(() => <WaitingChanges changes={[]} total={0} allHref="/activity" />);
  expect(root.textContent).toBe("Nothing is waiting.");
  expect(root.querySelector("ul")).toBeNull();
});

it("keeps the focus on the same change when another one arrives", () => {
  const [all, setAll] = createSignal(changes(2));
  const root = open(() => <WaitingChanges changes={all()} total={2} allHref="/activity" />);
  const second = find(root, "li:nth-child(2) a");
  const words = second.textContent;
  second.focus();
  setAll((now) => [{ ...now[0], title: "new", href: "/new" } as (typeof now)[number], ...now]);
  flush();
  expect(texts(root, "li")[0]).toContain("new");
  expect(document.activeElement?.textContent).toBe(words);
});

it("keeps apart two changes that lead to the same page", () => {
  const same = changes(2).map((change) => ({ ...change, href: "/versions" }));
  const [all, setAll] = createSignal(same);
  const root = open(() => <WaitingChanges changes={all()} total={2} allHref="/activity" />);
  const second = find(root, "li:nth-child(2) a");
  setAll((now) => now.slice(1));
  flush();
  expect(find(root, "li a") === second).toBe(true);
});
