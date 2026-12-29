import { createSignal, flush } from "solid-js";
import { expect, it } from "vitest";
import { find, open, pressable, texts } from "../testing.ts";
import { layOut, type MapBox, ProjectMap } from "./ProjectMap.tsx";

const box = (name: string, extra: Partial<Pick<MapBox, "detail" | "status">> = {}): MapBox => ({
  name,
  detail: "Service",
  icon: "package",
  href: `/${name}`,
  ...extra,
});

const shop = {
  addresses: [box("shop.example.com", { detail: "The internet" })],
  columns: [
    [box("storefront")],
    [box("orders", { status: { state: "slow", word: "Slow" } }), box("mailer"), box("cleanup")],
    [box("orders-db")],
  ],
  links: [
    { from: "shop.example.com", to: "storefront" },
    { from: "storefront", to: "orders" },
    { from: "orders", to: "orders-db" },
    { from: "mailer", to: "orders-db" },
  ],
};

it("is a list of links for people who cannot see the lines", () => {
  const root = open(() => (
    <ProjectMap title="The project shop, on Google Cloud" moreHref="/components" {...shop} />
  ));
  expect(texts(root, "ul a")).toEqual([
    "shop.example.comThe internet, uses storefront",
    "storefrontService, uses orders",
    "ordersService, Slow, uses orders-db",
    "mailerService, uses orders-db",
    "cleanupService",
    "orders-dbService",
  ]);
  expect(pressable(root, "storefrontService, uses orders").getAttribute("href")).toBe(
    "/storefront",
  );
});

it("draws a line only between boxes that are there", () => {
  const { wide } = layOut({ ...shop, links: [...shop.links, { from: "orders", to: "gone" }] });
  expect(wide.lines).toHaveLength(4);
  expect(wide.arrows).toHaveLength(3);
});

it("puts each step of a request further to the right, or further down on a phone", () => {
  const { boxes } = layOut(shop);
  const at = (name: string) => boxes.find((placed) => placed.box.name === name);
  expect(at("storefront")?.wide?.left).toBeGreaterThan(at("shop.example.com")?.wide?.left ?? 0);
  expect(at("storefront")?.tall?.top).toBeGreaterThan(at("shop.example.com")?.tall?.top ?? 0);
  expect(at("orders")?.tall?.top).toBe(at("mailer")?.tall?.top);
});

it("keeps three side by side on a phone, what needs a look among them", () => {
  const many = ["a", "b", "c", "d", "e"].map((name) => box(name));
  many[4] = box("e", { status: { state: "failed", word: "Failed" } });
  const { boxes, more } = layOut({ addresses: [], columns: [many], links: [] });
  expect(boxes.filter(({ tall }) => tall).map((placed) => placed.box.name)).toEqual(["a", "e"]);
  expect(boxes.filter(({ wide }) => wide)).toHaveLength(5);
  expect(more.map(({ count }) => count)).toEqual([3]);
});

it("makes room for a long name", () => {
  const long = box("payment-reconciliation-worker");
  const { boxes, tall, wide } = layOut({
    addresses: [],
    columns: [[long, box("b"), box("c")], [box("d")], [box("e")], [box("f")]],
    links: [],
  });
  const first = boxes.find((placed) => placed.box === long);
  const next = boxes.find((placed) => placed.box.name === "d");
  expect(first?.tall?.height).toBeGreaterThan(96);
  expect(next?.tall?.top).toBeGreaterThanOrEqual(first?.tall?.height ?? 0);
  const last = boxes.find((placed) => placed.box.name === "f");
  expect(tall.height).toBe((last?.tall?.top ?? 0) + (last?.tall?.height ?? 0));
  expect(first?.wide.height).toBeGreaterThan(76);
  expect(wide.height).toBeGreaterThan((first?.wide.height ?? 0) * 3);
});

it("keeps the focus when a state changes", () => {
  const [slow, setSlow] = createSignal(false);
  const root = open(() => (
    <ProjectMap
      title="shop"
      moreHref="/components"
      addresses={[]}
      columns={[
        [
          {
            name: "orders",
            detail: "Service",
            icon: "package",
            href: "/orders",
            status: slow() ? { state: "slow", word: "Slow" } : { state: "works", word: "Works" },
          },
        ],
      ]}
      links={[]}
    />
  ));
  const orders = find(root, "ul a");
  orders.focus();
  setSlow(true);
  flush();
  expect(orders.textContent).toBe("ordersService, Slow");
  expect(document.activeElement).toBe(orders);
});

it("keeps the boxes off the wall when the project has no address", () => {
  const { boxes, wide } = layOut({ addresses: [], columns: [[box("a")], [box("b")]], links: [] });
  expect(wide.wallLeft).toBe(0);
  expect(boxes[0]?.wide.left).toBeGreaterThan(0);
  expect((boxes[1]?.wide.left ?? 0) + (boxes[1]?.wide.width ?? 0)).toBeLessThan(100);
});
