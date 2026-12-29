import { createSignal, flush } from "solid-js";
import { expect, it } from "vitest";
import { find, open, pressable, texts } from "../testing.ts";
import { type Area, layOut, type MapBox, type MapContent } from "./layOut.ts";
import { ProjectMap } from "./ProjectMap.tsx";

const box = (name: string, extra: Partial<Pick<MapBox, "detail" | "status">> = {}): MapBox => ({
  id: name,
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
  expect(wide.arrows).toHaveLength(4);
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
            id: "orders",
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

const pointsOf = (line: string) => {
  const points: [number, number][] = [];
  let [x, y] = [0, 0];
  for (const [, command, list = ""] of line.matchAll(/([MCVH])([^MCVH]+)/g)) {
    const n = list.split(" ").map(Number);
    const [a = 0, b = 0, c = a, d = b, e = c, f = d] = n;
    const curve =
      {
        M: [a, b, a, b, a, b, a, b],
        V: [x, y, x, y, x, a, x, a],
        H: [x, y, x, y, a, y, a, y],
        C: [x, y, a, b, c, d, e, f],
      }[command ?? ""] ?? [];
    for (let step = 0; step <= 40; step += 1) {
      const t = step / 40;
      const weights = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t ** 2 * (1 - t), t ** 3];
      const at = (axis: number) =>
        weights.reduce((sum, weight, index) => sum + weight * (curve[index * 2 + axis] ?? 0), 0);
      points.push([at(0), at(1)]);
    }
    [x, y] = points.at(-1) ?? [0, 0];
  }
  return points;
};

const crossed = (lines: readonly string[], areas: readonly Area[]) =>
  lines
    .flatMap(pointsOf)
    .filter(([x, y]) =>
      areas.some(
        ({ left, top, width, height }) =>
          x > left + 0.1 && x < left + width - 0.1 && y > top + 0.5 && y < top + height - 0.5,
      ),
    );

const three = (step: string) => [1, 2, 3].map((n) => box(`${step}${n}`));

it.each<[string, MapContent["links"]]>([
  ["to the next step", [{ from: "a1", to: "b3" }]],
  ["past a step", [{ from: "a2", to: "c2" }]],
  [
    "past a step, twice",
    [
      { from: "a1", to: "c3" },
      { from: "a3", to: "d1" },
    ],
  ],
  ["back", [{ from: "b1", to: "a3" }]],
  ["back past a step", [{ from: "d1", to: "a2" }]],
  [
    "beside each other",
    [
      { from: "b1", to: "b2" },
      { from: "b3", to: "b2" },
    ],
  ],
  [
    "past a neighbour",
    [
      { from: "b1", to: "b3" },
      { from: "c3", to: "c1" },
    ],
  ],
])("never draws a line behind a box: %s", (_, links) => {
  const columns = [three("a"), three("b"), three("c"), three("d")];
  const { boxes, wide, tall } = layOut({ addresses: [], columns, links });
  expect(wide.lines).toHaveLength(links.length);
  expect(tall.lines).toHaveLength(links.length);
  expect(
    crossed(
      wide.lines,
      boxes.map((placed) => placed.wide),
    ),
  ).toEqual([]);
  expect(
    crossed(
      tall.lines,
      boxes.flatMap((placed) => placed.tall ?? []),
    ),
  ).toEqual([]);
  expect(Math.max(...wide.lines.flatMap(pointsOf).map(([, y]) => y))).toBeLessThan(wide.height);
});

it("points the arrow to the end of the line, also when it goes back", () => {
  const { boxes, wide } = layOut({
    addresses: [],
    columns: [[box("a")], [box("b")]],
    links: [{ from: "b", to: "a" }],
  });
  const a = boxes[0]?.wide;
  expect(wide.arrows).toEqual([
    {
      left: (a?.left ?? 0) + (a?.width ?? 0),
      top: (a?.top ?? 0) + (a?.height ?? 0) / 2,
      back: true,
    },
  ]);
});

it("tells apart a component and a resource with the same name", () => {
  const { boxes, wide } = layOut({
    addresses: [],
    columns: [[box("orders")], [{ ...box("orders"), id: "orders-database" }]],
    links: [{ from: "orders", to: "orders-database" }],
  });
  expect(wide.lines).toHaveLength(1);
  expect(boxes.map(({ uses }) => uses)).toEqual([["orders"], []]);
});

it("takes no room when there is nothing to draw", () => {
  expect(layOut({ addresses: [], columns: [], links: [] }).tall.height).toBe(0);
});

it("leads to the boxes that a phone does not show", () => {
  const many = ["a", "b", "c", "d", "e"].map((name) =>
    box(name, { status: { state: "failed", word: "Failed" } }),
  );
  const root = open(() => (
    <ProjectMap title="shop" moreHref="/components" addresses={[]} columns={[many]} links={[]} />
  ));
  const more = pressable(root, "3 moreSee Components");
  expect(more.getAttribute("href")).toBe("/components");
  expect(more.classList.contains("coral")).toBe(true);
});
