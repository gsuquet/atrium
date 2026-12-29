import { expect, it } from "vitest";
import { open, pressable, texts } from "../testing.ts";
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
  const root = open(() => <WaitingChanges changes={changes(5)} allHref="/activity" />);
  expect(texts(root, "li")).toEqual([
    "change-1storefront, by LeaReady",
    "change-2storefront, by LeaReady",
    "change-3storefront, by LeaReady",
  ]);
  expect(pressable(root, "All 5 changes").getAttribute("href")).toBe("/activity");
});

it("sends nobody elsewhere when all are here", () => {
  const root = open(() => <WaitingChanges changes={changes(3)} allHref="/activity" />);
  expect(root.textContent).not.toContain("All 3");
});
