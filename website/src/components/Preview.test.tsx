import { expect, it } from "vitest";
import { open, pressable, texts } from "../testing.ts";
import { Preview } from "./Preview.tsx";

it("opens the preview and its change", () => {
  const root = open(() => (
    <Preview
      branch="gift-cards"
      detail="Gift cards, and 3 fixes"
      address="gift-cards.storefront.example.com"
      status={{ state: "works", word: "Ready" }}
      action={{ label: "Put it live", href: "/paths/put-it-live" }}
      change={{ number: 52, href: "https://example.com/52" }}
    />
  ));
  expect(pressable(root, "Open it").getAttribute("href")).toBe(
    "https://gift-cards.storefront.example.com",
  );
  expect(pressable(root, "Change 52").getAttribute("href")).toBe("https://example.com/52");
  expect(pressable(root, "Put it live").getAttribute("href")).toBe("/paths/put-it-live");
});

it("offers nothing to press when there is no address, action or change", () => {
  const root = open(() => (
    <Preview
      branch="stock"
      detail="Shows what is in stock"
      status={{ state: "running", word: "Checking" }}
    />
  ));
  expect(texts(root, "a, button")).toEqual([]);
  expect(root.querySelector(".notice-actions")).toBeNull();
});
