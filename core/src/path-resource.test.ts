import { expect, it } from "vitest";
import type { Document, Json } from "./documents.ts";
import { keptBy, offering, shop, typesAt } from "./example.test-support.ts";
import { documentOf, homeShop, limited, prepareAs } from "./example-paths.test-support.ts";
import type { Answers } from "./ports.ts";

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

it.each([
  ["event-stream", "shop-events", undefined, "None. Its events can be lost"],
  ["analytics", "shop-analytics", 1, "Backed up every night"],
  ["git-storage", "shop-git", 1, "Backed up every night"],
])("adds %s", (what, name, gigabytes, backup) => {
  const { written, row } = prepareAs("lea", "resource", {
    project: "shop",
    what,
    use: ["storefront"],
  });
  expect(written?.[`${shop}/resources/${name}.yaml`]).toEqual({
    type: what,
    ...(gigabytes === undefined ? {} : { gigabytes }),
    runs: "cloud",
  });
  expect(row("Backup")).toBe(backup);
});

const platformFile = "platform.yaml";
const asked = { project: "shop", what: "database", how: "new", use: ["orders"] };
const places = {
  cloud: { name: "Cloudflare", previews: true, backups: true },
  paid: { name: "Google Cloud" },
  home: { name: "At home", home: true },
};
const offers = {
  cloud: { "web-app": 0, database: { cost: 0, largest: 0.5, speaks: "SQLite" } },
  paid: { "web-app": 3, database: { cost: 9, speaks: "PostgreSQL" } },
  home: { database: { cost: 0, largest: 5, speaks: "PostgreSQL" } },
};
const placesOnly = (some: Document) => ({
  [platformFile]: { ...documentOf(platformFile), places: some },
});
const twoLanguages = { ...placesOnly(places), ...typesAt(offers) };
const newDatabase = `${shop}/resources/shop-db-2.yaml`;

it("never asks for a provider, nor names one", () => {
  const { question, shown, questions, written } = prepareAs("lea", "resource", asked);
  expect(question("place")).toBeUndefined();
  expect(written).toMatchObject({ [newDatabase]: { runs: "cloud" } });
  expect(JSON.stringify([shown, questions])).not.toMatch(/Cloudflare|Google|home/i);
  expect(prepareAs("lea", "resource", { ...asked, place: "paid" }).state).toBe("blocked");
});

it("puts it beside the components that use it, not beside the project", () => {
  const orders = { ...documentOf(`${shop}/components/orders.yaml`), runs: "paid" };
  const changes = { [`${shop}/components/orders.yaml`]: orders };
  expect(prepareAs("lea", "resource", asked, changes).written).toMatchObject({
    [newDatabase]: { runs: "paid" },
  });
  const both = { ...asked, use: ["orders", "storefront"] };
  expect(prepareAs("lea", "resource", both, changes).written).toMatchObject({
    [newDatabase]: { runs: "cloud" },
  });
});

it("puts new ones where the platform says", () => {
  const changes = keptBy({ database: "paid" });
  const { written, row } = prepareAs("lea", "resource", asked, changes);
  expect(written).toMatchObject({ [newDatabase]: { runs: "paid" } });
  expect(row("Cost")).toBe("About €9 a month");
  const queue = { project: "shop", what: "queue", use: ["orders"] };
  expect(prepareAs("lea", "resource", queue, changes).written).toMatchObject({
    [`${shop}/resources/shop-queue.yaml`]: { runs: "cloud" },
  });
});

it("asks which language the code needs, and never guesses it", () => {
  const { question, state } = prepareAs("lea", "resource", asked, twoLanguages);
  expect(state).toBe("asking");
  expect(question("speaks")).toMatchObject({
    label: "Which database does your code need?",
    value: "",
    fault: "Choose what your code speaks.",
    choices: [
      { value: "PostgreSQL", text: "PostgreSQL" },
      { value: "SQLite", text: "SQLite" },
    ],
  });
  const { row, written } = prepareAs(
    "lea",
    "resource",
    { ...asked, speaks: "SQLite" },
    twoLanguages,
  );
  expect(row("Your code must speak")).toBe("SQLite");
  expect(written).toMatchObject({ [newDatabase]: { gigabytes: 0.5, runs: "cloud" } });
});

it("offers only the sizes that something can hold, and takes what holds the size", () => {
  const sizes = (answers: Answers) =>
    prepareAs("lea", "resource", { ...asked, ...answers }, twoLanguages);
  expect(sizes({ speaks: "SQLite" }).choices("size")).toEqual(["0.5"]);
  expect(sizes({ speaks: "PostgreSQL" }).choices("size")).toEqual(["1", "5", "20"]);
  expect(sizes({ speaks: "SQLite", size: "20" }).fault("size")).toBe(
    "One holds 0.5 GB at most. Choose a smaller size.",
  );

  const changes = offering({ cloud: { database: { cost: 0, largest: 0.5 } } });
  const small = prepareAs("lea", "resource", asked, changes);
  expect(small.choices("size")).toEqual(["0.5", "1", "5", "20"]);
  expect(small.written).toMatchObject({ [newDatabase]: { gigabytes: 0.5, runs: "cloud" } });
  const large = prepareAs("lea", "resource", { ...asked, size: "5" }, changes);
  expect(large.written).toMatchObject({ [newDatabase]: { gigabytes: 5, runs: "paid" } });
  expect(large.question("size")?.choices?.map(({ hint }) => hint)).toEqual([
    "€0.",
    "About €9 a month.",
    "About €9 a month.",
    "About €9 a month.",
  ]);
});

it("offers no size of a place that it would not take", () => {
  const changes = offering({ paid: { database: { cost: 9, largest: 0.5 } } });
  const { choices, written } = prepareAs("lea", "resource", asked, changes);
  expect(choices("size")).toEqual(["1", "5", "20"]);
  expect(written).toMatchObject({ [newDatabase]: { gigabytes: 1, runs: "cloud" } });
});

it("shows the price with each size, before the check", () => {
  const answers = { ...asked, speaks: "PostgreSQL" };
  const { question, row } = prepareAs("lea", "resource", answers, twoLanguages);
  expect(new Set(question("size")?.choices?.map(({ hint }) => hint))).toEqual(
    new Set(["About €9 a month."]),
  );
  expect(row("Cost")).toBe("About €9 a month");
});

it("says what the code must speak when it connects to one that exists", () => {
  const connect = { project: "shop", how: "shop-db", use: ["storefront"] };
  const { row } = prepareAs("lea", "resource", connect, twoLanguages);
  expect(row("Your code must speak")).toBe("SQLite");
});

it("offers what the named place has, and nothing of the others", () => {
  const named = { ...twoLanguages, ...typesAt(offers, { database: "cloud" }) };
  const { question, choices, row } = prepareAs("lea", "resource", asked, named);
  expect(question("speaks")).toBeUndefined();
  expect(choices("size")).toEqual(["0.5"]);
  expect(row("Your code must speak")).toBe("SQLite");
});

it("speaks of previews when the components that use it have them, wherever it is kept", () => {
  const changes = keptBy({ database: "paid" });
  expect(prepareAs("lea", "resource", asked, changes).row("Previews and Live")).toBe(
    "Separate data",
  );
  const orders = { ...documentOf(`${shop}/components/orders.yaml`), runs: "paid" };
  const paid = {
    ...keptBy({ database: "cloud" }),
    [`${shop}/components/orders.yaml`]: orders,
  };
  expect(prepareAs("lea", "resource", asked, paid).row("Test and Live")).toBe("Separate data");
});

it("does not ask for a language when only one is there, but says it", () => {
  const changes = {
    ...placesOnly({ cloud: { name: "Cloud" }, home: places.home }),
    ...typesAt({ cloud: offers.paid, home: offers.home }),
  };
  const { question, row } = prepareAs("lea", "resource", asked, changes);
  expect(question("speaks")).toBeUndefined();
  expect(row("Your code must speak")).toBe("PostgreSQL");
});

it("tells the backup of this kind of storage, not of the whole provider", () => {
  const changes = offering({ cloud: { database: { cost: 0, backups: false } } });
  expect(prepareAs("lea", "resource", asked).row("Backup")).toBe("Backed up every night");
  expect(prepareAs("lea", "resource", asked, changes).row("Backup")).toBe("No backup yet");
});

it("says that the platform cannot hold it, without naming a provider", () => {
  const { obstacle } = prepareAs(
    "sam",
    "resource",
    { project: "blog" },
    { ...placesOnly({ cloud: places.cloud }), ...typesAt({ cloud: { "web-app": 0 } }) },
  );
  expect(obstacle).toEqual({
    title: "Nothing can hold this yet",
    text: "The platform has no database yet. Change an answer, or ask the people who run the platform.",
  });
});

it("keeps a resource of a home project at home, whatever the platform says", () => {
  const changes = { [`${shop}/project.yaml`]: homeShop, ...keptBy({ queue: "cloud" }) };
  const queue = { project: "shop", what: "queue", use: ["orders"] };
  expect(prepareAs("lea", "resource", queue, changes).written).toMatchObject({
    [`${shop}/resources/shop-queue.yaml`]: { runs: "home" },
  });
  const without = { ...changes, ...typesAt({ cloud: { queue: 0 } }) };
  expect(prepareAs("lea", "resource", queue, without).obstacle?.text).toContain(
    "The platform has no queue at home yet.",
  );
});

it("counts against the limit of the owner, whoever adds it, and can be retired again", () => {
  const changes = {
    "people/lea.yaml": limited(5, 8),
    ...keptBy({ queue: "paid" }),
  };
  const asked = { project: "shop", what: "queue", use: ["orders"] };
  expect(prepareAs("sam", "resource", asked, changes).obstacle?.title).toBe(
    "This is above the limit of lea",
  );
  expect(prepareAs("sam", "resource", asked).undo).toEqual({
    text: "Retire it",
    path: "retire",
    answers: { what: "shop-queue" },
  });
});

it("offers the sizes of the file of the type, and asks for none when it has none", () => {
  const database = "types/resources/database.yaml";
  const sizes = (settings: Document) =>
    prepareAs("lea", "resource", asked, {
      [database]: { ...documentOf(database), settings },
    });
  expect(sizes({ gigabytes: { sizes: [50, 2] } }).choices("size")).toEqual(["2", "50"]);
  const without = sizes({});
  expect(without.question("size")).toBeUndefined();
  expect(without.written?.[newDatabase]).toEqual({ type: "database", runs: "cloud" });
});

it("refuses a size of the file of the type that nothing can hold", () => {
  const database = "types/resources/database.yaml";
  const settings = { gigabytes: { sizes: [50, 2] } };
  const places = { cloud: { cost: 0, largest: 5 } };
  const { fault } = prepareAs(
    "lea",
    "resource",
    { ...asked, size: "50" },
    { [database]: { ...documentOf(database), settings, places } },
  );
  expect(fault("size")).toBe("One holds 5 GB at most. Choose a smaller size.");
});

const noParts = {
  "projects/atrium/components/atrium.yaml": undefined,
  [`${shop}/project.yaml`]: homeShop,
  [`${shop}/components/orders.yaml`]: undefined,
  [`${shop}/components/storefront.yaml`]: undefined,
  [`${shop}/resources/shop-db.yaml`]: undefined,
  [`${shop}/endpoints/shop.example.com.yaml`]: undefined,
};
const everyType = Object.keys(typesAt({}));
const typesAs = (held: Json | undefined) =>
  Object.fromEntries(everyType.map((file) => [file, held]));

it.each(["component", "resource"] as const)("says so when no type of %s exists", (path) => {
  const { obstacle } = prepareAs("sam", path, {}, { ...noParts, ...typesAs(undefined) });
  expect(obstacle).toMatchObject({ title: `The platform has no type of ${path} yet` });
});

it.each(["component", "resource"] as const)(
  "names the file when no type of %s is right",
  (path) => {
    const { obstacle } = prepareAs("sam", path, {}, { ...noParts, ...typesAs("none") });
    expect(obstacle).toMatchObject({
      title: `No type of ${path} can be read`,
      detail: expect.stringContaining(`types/${path}s/`),
    });
  },
);

it("says why a type with a mistake cannot be chosen", () => {
  const { fault, choices } = prepareAs(
    "sam",
    "resource",
    { project: "blog", what: "queue" },
    { "types/resources/queue.yaml": "none" },
  );
  expect(choices("what")).not.toContain("queue");
  expect(fault("what")).toBe("types/resources/queue.yaml has a mistake. Correct it in Git first.");
});
