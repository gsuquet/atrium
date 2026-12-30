import { filesOf } from "@atrium/core";
import { afterEach, expect, it, vi } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { pressable } from "../src/testing.ts";
import { atrium, find, press, see, texts } from "./atrium.tsx";

const address = "/projects/shop/endpoints/shop.example.com";
const file = "projects/shop/endpoints/shop.example.com.yaml";

const hrefOf = (root: ParentNode, words: string) => pressable(root, words).getAttribute("href");

const noPress = (root: ParentNode, words: string) =>
  expect(texts(root, "a, button").filter((text) => text.trim().startsWith(words))).toEqual([]);

afterEach(() => vi.restoreAllMocks());

it("opens, and says who can open it and where it leads", async () => {
  const root = atrium().visit(address);
  await see(root, "Endpoint of storefront, in shop");
  expect(find(root, "h1").textContent).toBe("shop.example.com");
  expect(hrefOf(root, "Open it")).toBe("https://shop.example.com");
  expect(hrefOf(root, "Everyone on the internet can open itChange who can reach it")).toBe(
    "/paths/reach?what=shop.example.com",
  );
  expect(hrefOf(root, "It leads to storefrontWeb app, on Cloudflare")).toBe(
    "/projects/shop/components/storefront",
  );
  expect(root.textContent).toContain(file);
  noPress(root, "Retire");
});

it("copies the address, and says whether it worked", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const root = atrium().visit(address);
  await see(root, "Copy the address");
  press(root, "Copy the address");
  await see(root, "Copied");
  expect(writeText).toHaveBeenCalledWith("https://shop.example.com");
  writeText.mockRejectedValueOnce(new Error("no"));
  press(root, "Copy the address");
  await see(root, "Not copied");
});

it("says that it is closed, and does not open it", async () => {
  const { visit, walk } = atrium();
  await walk("reach", { what: "shop.example.com", who: "nobody" });
  const root = visit(address);
  await see(root, "Closed", "Nobody can open it");
  noPress(root, "Open it");
  noPress(root, "Copy the address");
  noPress(root, "Change who can reach it");
  expect(hrefOf(root, "Open this address again")).toBe(
    "/paths/endpoint?what=storefront&name=shop.example.com",
  );
  expect(root.textContent).toContain("Close shop.example.com");
});

it("does not open what leads to a retired component", async () => {
  const { visit, walk } = atrium();
  await walk("retire", { what: "storefront" });
  const root = visit(address);
  await see(root, "storefront is retired");
  noPress(root, "Open it");
  noPress(root, "Open this address again");
  expect(root.textContent).not.toContain("can open it");
});

it("changes nothing for who may only look", async () => {
  const root = atrium().visit("/projects/blog/endpoints/blog.example.com");
  await see(root, "Everyone on the internet", "It leads to site");
  expect(root.textContent).not.toContain("Change who can reach it");
  expect(hrefOf(root, "Open it")).toBe("https://blog.example.com");
});

it("shows the mistake in its file, or that nothing is here", async () => {
  const { visit } = atrium({
    documents: { ...documents, ...filesOf({ [file]: { to: "nowhere" } }) },
  });
  await see(visit(address), "Its file has a mistake", "nowhere");
  await see(atrium({ person: "ana" }).visit(address), "Nothing here");
});

it("is marked as retired with its component, and comes back with it", async () => {
  const { visit, walk } = atrium();
  await walk("retire", { what: "storefront" });
  const root = visit(address);
  await see(root, "storefront is retired", "Nothing answers at this address now.");
  expect(find(root, "header .status-mark").textContent).toBe("Retired");
  expect(hrefOf(root, "Bring it back")).toBe("/paths/bring?what=storefront");
});

const failed = {
  state: "failed",
  while: "starting",
  error: "No certificate",
  stillRuns: true,
} as const;

it("does not say that it is closed before it is", async () => {
  const { visit, walk, deliver } = atrium();
  const id = await walk("reach", { what: "shop.example.com", who: "nobody" });
  const statuses = [
    [{ state: "building" }, "Changing"],
    [failed, "Change stopped"],
  ] as const;
  for (const [progress, status] of statuses) {
    deliver(id, progress);
    const root = visit(address);
    await see(root, "Close shop.example.com");
    expect(find(root, "header .status-mark").textContent).toBe(status);
    expect(root.textContent).not.toContain("Nobody can open it");
    noPress(root, "Open this address again");
  }
  await see(visit(address), "shop.example.com stayed open to everyone on the internet");
});

it("does not say who can open it when opening it did not work", async () => {
  const { visit, walk, deliver } = atrium();
  const answers = { what: "orders", who: "internet", name: "orders.example.com" };
  deliver(await walk("endpoint", answers), { ...failed, stillRuns: false });
  const root = visit("/projects/shop/endpoints/orders.example.com");
  await see(root, "Change stopped", "No certificate.", "Its last change did not work");
  expect(root.textContent).not.toContain("can open it");
  noPress(root, "Open it");
  const list = visit("/projects/shop/components");
  await see(list, "orders.example.com", "Not known now");
});
