import { expect, it } from "vitest";
import { shop } from "./example.test-support.ts";
import { documentOf, homeShop, limited, prepareAs } from "./example-paths.test-support.ts";

const storefrontFile = `${shop}/components/storefront.yaml`;

it("connects the components, keeping what else is in their files", () => {
  const storefront = { ...documentOf(storefrontFile), note: "by hand" };
  const { written, row, press } = prepareAs(
    "lea",
    "resource",
    { project: "shop", what: "queue", use: ["storefront"] },
    { [storefrontFile]: storefront },
  );
  expect(written).toEqual({
    [`${shop}/resources/shop-queue.yaml`]: { type: "queue", runs: "cloud" },
    [storefrontFile]: { ...storefront, uses: ["shop-queue"] },
  });
  expect(row("Starts again")).toBe("storefront, once");
  expect(row("Backup")).toBe("None. What waits in it can be lost");
  expect(press?.pressed.done.rows).toContainEqual({ name: "Connected to", value: "storefront" });
});

it("connects to the one that exists, without a cost, and says that it cannot be undone", () => {
  const { written, choices, undo, press, row } = prepareAs("lea", "resource", {
    project: "shop",
    use: ["storefront"],
  });
  expect(choices("how")).toEqual(["shop-db", "new"]);
  expect(choices("use")).toEqual(["storefront"]);
  expect(Object.keys(written ?? {})).toEqual([storefrontFile]);
  expect(undo).toHaveProperty("never");
  expect(press?.pressed.steps).toEqual(["storefront starts again", "shop-db answers"]);
  expect(row("Cost")).toBe("€0");
});

it("does not offer one that every component uses already", () => {
  const all = { [storefrontFile]: { ...documentOf(storefrontFile), uses: ["shop-db"] } };
  const { question } = prepareAs("lea", "resource", { project: "shop", use: ["orders"] }, all);
  expect(question("how")).toBeUndefined();
});

it("gives a second one its own name", () => {
  const { written } = prepareAs("lea", "resource", {
    project: "shop",
    how: "new",
    size: "5",
    use: ["orders"],
  });
  expect(written).toMatchObject({
    [`${shop}/resources/shop-db-2.yaml`]: { type: "database", gigabytes: 5 },
    [`${shop}/components/orders.yaml`]: { uses: ["shop-db", "shop-db-2"] },
  });
});

it("wants to know who uses it, unless nothing runs yet", () => {
  expect(prepareAs("lea", "resource", { project: "shop", what: "cache" }).fault("use")).toBe(
    "Choose at least one component.",
  );
  const alone = prepareAs("sam", "resource", { project: "blog", what: "cache" });
  expect([alone.state, alone.row("Used by"), alone.row("Starts again")]).toEqual([
    "ready",
    "Nothing yet",
    undefined,
  ]);
});

it("says why no place can hold it, before anything else", () => {
  const places = { cloud: { name: "Cloudflare", previews: true, offers: { "web-app": 0 } } };
  const { obstacle } = prepareAs(
    "sam",
    "resource",
    { project: "blog", place: "cloud" },
    { "platform.yaml": { ...documentOf("platform.yaml"), places } },
  );
  expect(obstacle).toEqual({
    title: "Nothing can run this yet",
    text: "Cloudflare: it has no database yet. Change an answer, or ask the people who run the platform.",
  });
});

it("keeps a resource of a home project at home", () => {
  const changes = { [`${shop}/project.yaml`]: homeShop };
  const asked = { project: "shop", what: "queue", use: ["orders"] };
  expect(prepareAs("lea", "resource", asked, changes).row("Runs")).toBe("At home");
  expect(prepareAs("lea", "resource", { ...asked, place: "cloud" }, changes).fault("place")).toBe(
    "It would leave your home. Choose At home.",
  );
});

it("counts against the limit of the owner, whoever adds it, and can be retired again", () => {
  const changes = { "people/lea.yaml": limited(5, 8) };
  const asked = { project: "shop", what: "queue", use: ["orders"], place: "paid" };
  expect(prepareAs("sam", "resource", asked, changes).obstacle?.title).toBe(
    "This is above the limit of lea",
  );
  expect(prepareAs("sam", "resource", asked).undo).toEqual({
    text: "Retire it",
    path: "retire",
    answers: { what: "shop-queue" },
  });
});
