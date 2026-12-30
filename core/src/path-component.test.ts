import { expect, it } from "vitest";
import type { Document } from "./documents.ts";
import { everyOffer, keptBy, offering, shop, typesAt } from "./example.test-support.ts";
import {
  documentOf,
  homeShop,
  limited,
  paidShop,
  prepareAs,
  retired,
} from "./example-paths.test-support.ts";

const answers = {
  project: "shop",
  what: "web-app",
  name: "gift-cards",
  source: "https://code.example.com/lea/gift-cards.git",
};
const file = `${shop}/components/gift-cards.yaml`;

it("writes the component beside the rest of its project", () => {
  const { written, state, row, done } = prepareAs("lea", "component", answers);
  expect(state).toBe("ready");
  expect(written).toEqual({
    [file]: {
      type: "web-app",
      repository: "code.example.com/lea/gift-cards",
      runs: "cloud",
      uses: [],
    },
  });
  expect(row("With it, database")).toBeUndefined();
  expect(row("Goes live")).toBe("At once, from the main branch");
  expect(done("Who can reach it")).toBe("Only its own project, until you open an endpoint");
});

it.each([
  ["database", "gift-cards-db", 1],
  ["file-storage", "gift-cards-files", 10],
])("makes the %s with it, in the same change", (stores, name, gigabytes) => {
  const { written, undo, shown, press } = prepareAs("lea", "component", { ...answers, stores });
  expect(press?.pressed.things).toContain(name);
  expect(shown?.changes.map(({ value }) => value)).toContain(
    `${name}, ${gigabytes} GB. Backed up every night`,
  );
  expect(written).toMatchObject({
    [file]: { uses: [name] },
    [`${shop}/resources/${name}.yaml`]: { type: stores, gigabytes, runs: "cloud" },
  });
  expect(undo).toMatchObject({ text: "Retire it", answers: { what: "gift-cards" } });
});

it("runs a ready-made image somewhere that can, and says that it is not live yet", () => {
  const source = "images.example.com/lea/gift-cards:1.0.0";
  const { written, press, row } = prepareAs("lea", "component", {
    ...answers,
    from: "image",
    source,
  });
  expect(written).toMatchObject({ [file]: { image: source, runs: "paid" } });
  expect(press?.pressed.done.title).toBe("gift-cards runs on Test");
  expect(row("Goes live")).toContain("Not yet");
  expect(press?.pressed.steps[0]).toBe("The image is fetched");
});

it("does not say that a background job answers", () => {
  const { press, done } = prepareAs("lea", "component", { ...answers, what: "background-job" });
  expect(press?.pressed.steps[1]).toBe("gift-cards runs");
  expect(done("Who can reach it")).toBeUndefined();
});

const fullAddress = "Write a full address, for example code.example.com/lea/gift-cards.";
const fullImage =
  "Write the name of the image with its version, for example images.example.com/lea/gift-cards:1.0.0.";

it.each([
  ["repository", "", "Paste the address of the repository."],
  ["repository", "gift-cards", fullAddress],
  ["repository", "code.example.com/lea", fullAddress],
  ["repository", "code.example.com/../x", fullAddress],
  ["repository", "code.example.com//x", fullAddress],
  ["repository", "code_example.com/lea/x", fullAddress],
  ["repository", "localhost/lea/x", fullAddress],
  ["image", "images.example.com/le a/x:1", fullImage],
  ["repository", `code.example.com/lea/${"a".repeat(200)}`, fullAddress],
  ["image", "nginx", fullImage],
  ["image", "images.example.com/lea/x", fullImage],
  ["image", "images.example.com/lea/x:latest", "Choose a version: “latest” changes by itself."],
])("refuses the %s “%s”", (from, source, fault) => {
  expect(prepareAs("lea", "component", { ...answers, from, source }).fault("source")).toBe(fault);
});

it("accepts an image by its digest, and a host with a port", () => {
  for (const source of [
    `images.example.com/lea/x@sha256:${"a".repeat(64)}`,
    "images.example.com:5000/x:1",
  ]) {
    expect(
      prepareAs("lea", "component", { ...answers, from: "image", source }).fault("source"),
    ).toBeUndefined();
  }
});

it("answers at once about a long address that is not one", () => {
  const source = `code.example.com/${"a.".repeat(240)}!`;
  const { fault } = prepareAs("lea", "component", { ...answers, source });
  expect(fault("source")).toBe(fullAddress);
}, 200);

it("does not take the repository of a project that a person cannot change", () => {
  const source = "https://code.example.com/Sam/atrium";
  expect(prepareAs("lea", "component", { ...answers, source }).fault("source")).toContain(
    "A project of somebody else uses this repository",
  );
  expect(prepareAs("sam", "component", { ...answers, source }).fault("source")).toContain(
    "or add it to that project",
  );
  expect(prepareAs("sam", "component", { ...answers, source, project: "blog" }).state).toBe(
    "ready",
  );
  const broken = { "projects/atrium/components/atrium.yaml": { repository: source } };
  expect(prepareAs("lea", "component", { ...answers, source }, broken).state).toBe("asking");
});

it("stops above the limit of the owner, and shows a member no amount", () => {
  const changes = {
    [`${shop}/project.yaml`]: paidShop,
    "people/lea.yaml": limited(5, 10),
  };
  const asked = { ...answers, stores: "database", place: "paid" };
  const lea = prepareAs("lea", "component", asked, changes);
  expect(lea.obstacle?.title).toBe("This is above your limit");
  expect(lea.checks).toContainEqual({
    state: "bad",
    text: "All your projects: €0 a month now, €12 after. The limit is €10",
  });
  const sam = prepareAs("sam", "component", asked, changes);
  expect(sam.obstacle?.title).toBe("This is above the limit of lea");
  expect(sam.checks).toContainEqual({ state: "bad", text: "It is above the limit of lea" });
  expect([lea.press, sam.press]).toEqual([undefined, undefined]);
});

it("allows exactly the limit", () => {
  const changes = { [`${shop}/project.yaml`]: paidShop, "people/lea.yaml": limited(5, 12) };
  const asked = { ...answers, stores: "database", place: "paid" };
  expect(prepareAs("lea", "component", asked, changes).state).toBe("ready");
});

it("does not guess a cost when a file of the owner cannot be read", () => {
  const lost = { owner: "lea", members: {}, privacy: "private", runs: "moon" };
  const changes = { "projects/lost/project.yaml": lost, [`${shop}/project.yaml`]: paidShop };
  const { obstacle } = prepareAs("sam", "component", { ...answers, place: "paid" }, changes);
  expect(obstacle).toMatchObject({
    title: "The costs of lea cannot be counted",
    text: "A file of lea has a mistake. Correct it in Git, or ask the people who run the platform.",
  });
  expect(
    prepareAs(
      "sam",
      "component",
      { ...answers, place: "paid" },
      { "people/lea.yaml": { limits: "none" }, [`${shop}/project.yaml`]: paidShop },
    ).obstacle?.text,
  ).toContain("people/lea.yaml has a mistake.");
});

it("asks for another name when it, or its storage, would take one that exists", () => {
  expect(prepareAs("lea", "component", { ...answers, name: "orders" }).fault("name")).toBe(
    "orders exists already. Choose another name.",
  );
  const orders = { type: "service", image: "a.example/b:1", runs: "cloud", retired };
  expect(
    prepareAs(
      "lea",
      "component",
      { ...answers, name: "orders" },
      {
        [`${shop}/components/orders.yaml`]: orders,
      },
    ).fault("name"),
  ).toContain("is retired, and its name is kept");
  expect(
    prepareAs("lea", "component", { ...answers, name: "shop", stores: "database" }).obstacle,
  ).toMatchObject({
    title: "The name of its storage is not free",
    text: expect.stringContaining("shop-db exists already"),
  });
});

it("keeps the name that the previews of another component have", () => {
  const named = (name: string, there: string) =>
    prepareAs(
      "lea",
      "component",
      { ...answers, name },
      {
        [`${shop}/components/${there}.yaml`]: {
          type: "service",
          image: "a.example/b:1",
          runs: "cloud",
        },
      },
    ).fault("name");
  expect(named("cart-previews", "cart")).toBe(
    "cart-previews is the name of the previews of cart. Choose another name.",
  );
  const wrong = { [`${shop}/components/cart.yaml`]: { type: "service" } };
  expect(
    prepareAs(
      "sam",
      "component",
      { ...answers, project: "atrium", name: "cart-previews" },
      wrong,
    ).fault("name"),
  ).toContain("the previews of cart");
  expect(named("cart", "cart-previews")).toBe(
    "The previews of cart need the name cart-previews, which exists already. Choose another name.",
  );
});

it("offers only the projects that a person may change", () => {
  expect(prepareAs("sam", "component").choices("project")).toEqual(["atrium", "blog", "shop"]);
  expect(prepareAs("lea", "component", { project: "blog" }).fault("project")).toContain(
    "“blog” is not a choice here",
  );
});

it("promises no way back that the platform does not allow", () => {
  const { undo } = prepareAs("sam", "component", { ...answers, project: "atrium" });
  expect(undo).toHaveProperty("never");
});

it("does not say that an image goes live by itself, even where there are previews", () => {
  const platform = documentOf("platform.yaml");
  const places = platform.places as Record<string, Document>;
  const cloud = { ...places.cloud, images: true };
  const { row, press } = prepareAs(
    "lea",
    "component",
    { ...answers, from: "image", source: "images.example.com/lea/x:1" },
    { "platform.yaml": { ...platform, places: { ...places, cloud } } },
  );
  expect(row("Runs on")).toBe("Cloudflare");
  expect(row("Goes live")).toContain("Not yet");
  expect(press?.pressed.done.title).toBe("gift-cards runs on Test");
});

it("says why no place can run it", () => {
  const image = { from: "image", source: "images.example.com/lea/x:1" };
  const platform = documentOf("platform.yaml");
  const { cloud } = platform.places as Record<string, Document>;
  const { obstacle } = prepareAs(
    "lea",
    "component",
    { ...answers, ...image },
    {
      "platform.yaml": { ...platform, places: { cloud: cloud ?? {} } },
      ...typesAt({ cloud: everyOffer.cloud }),
    },
  );
  expect(obstacle?.text).toContain("Cloudflare: it does not run ready-made images yet.");
});

it.each(["https://code.example.com:443/sam/atrium.git.git", "code.example.com./sam/atrium"])(
  "knows the repository of somebody else under another spelling: %s",
  (source) => {
    expect(prepareAs("lea", "component", { ...answers, source }).fault("source")).toContain(
      "somebody else",
    );
  },
);

it("keeps a component of a home project at home, and says when nothing is backed up", () => {
  const changes = { [`${shop}/project.yaml`]: homeShop };
  const asked = { ...answers, stores: "database" };
  const { written, row } = prepareAs("lea", "component", asked, changes);
  expect(written).toMatchObject({ [file]: { runs: "home" } });
  expect(row("With it, database")).toContain("No backup yet");
  expect(prepareAs("lea", "component", { ...asked, place: "cloud" }, changes).fault("place")).toBe(
    "It would leave your home. Choose At home.",
  );
});

it.each(["repository_", "Repository"])(
  "keeps a repository with its owner when the field reads %s",
  (key) => {
    const source = "code.example.com/sam/atrium";
    const broken = { "projects/atrium/components/atrium.yaml": { type: "web-app", [key]: source } };
    expect(prepareAs("lea", "component", { ...answers, source }, broken).fault("source")).toContain(
      "somebody else",
    );
  },
);

it("does not take the repository of a project that a person may only look at", () => {
  const changes = {
    "projects/garden/project.yaml": {
      owner: "sam",
      members: { lea: "look" },
      privacy: "private",
      runs: "cloud",
    },
    "projects/garden/components/plants.yaml": {
      type: "web-app",
      repository: "a.example/b/plants",
      runs: "cloud",
    },
    "projects/blog/project.yaml": {
      ...documentOf("projects/blog/project.yaml"),
      members: { lea: "change" },
    },
  };
  const asked = { ...answers, project: "blog", source: "a.example/b/plants" };
  expect(prepareAs("lea", "component", asked, changes).fault("source")).toContain("somebody else");
  expect(prepareAs("sam", "component", asked, changes).state).toBe("ready");
});

it.each([
  [
    { source: "https://Code.example.com/lea/plants.git" },
    "The repository",
    "code.example.com/lea/plants",
  ],
  [{ from: "image", source: "a.example/b:1" }, "The image", "a.example/b:1"],
])("names what it runs before you press: %j", (answers, name, value) => {
  const { row, press } = prepareAs("lea", "component", {
    project: "shop",
    name: "gift-cards",
    ...answers,
  });
  expect(row(name)).toBe(value);
  expect(JSON.stringify(press?.edit)).toContain(value);
});

it("keeps its database where the platform says, and counts both costs", () => {
  const { written, row, question } = prepareAs(
    "lea",
    "component",
    { ...answers, stores: "database" },
    keptBy({ database: "paid" }),
  );
  expect(written).toMatchObject({
    [file]: { runs: "cloud" },
    [`${shop}/resources/gift-cards-db.yaml`]: { runs: "paid" },
  });
  expect(row("Runs on")).toBe("Cloudflare");
  expect(row("Cost")).toBe("About €9 a month");
  expect(question("place")?.choices?.[0]).toMatchObject({
    value: "cloud",
    cost: "About €9 a month",
  });
});

it("keeps its database beside itself, when that speaks the language of its code", () => {
  const changes = typesAt({
    cloud: { "web-app": 0, database: { cost: 0, largest: 0.5, speaks: "SQLite", backups: false } },
    paid: { "web-app": 3, database: { cost: 9, speaks: "PostgreSQL" } },
  });
  const asked = { ...answers, stores: "database" };
  expect(prepareAs("lea", "component", asked, changes).fault("speaks")).toBe(
    "Choose what your code speaks.",
  );
  const beside = prepareAs("lea", "component", { ...asked, speaks: "SQLite" }, changes);
  expect(beside.row("With it, database")).toBe("gift-cards-db, 0.5 GB. No backup yet");
  expect(beside.row("Your code must speak")).toBe("SQLite");
  const other = prepareAs("lea", "component", { ...asked, speaks: "PostgreSQL" }, changes);
  expect(other.written).toMatchObject({
    [file]: { runs: "cloud" },
    [`${shop}/resources/gift-cards-db.yaml`]: { gigabytes: 1, runs: "paid" },
  });
});

it("takes a place that holds the usual size before a smaller one beside it", () => {
  const changes = offering({ cloud: { database: { cost: 0, largest: 0.1 } } });
  const asked = { ...answers, stores: "database" };
  const { written, row, question } = prepareAs("lea", "component", asked, changes);
  expect(written).toMatchObject({
    [`${shop}/resources/gift-cards-db.yaml`]: { gigabytes: 1, runs: "paid" },
  });
  expect(row("Cost")).toBe("About €9 a month");
  expect(question("place")?.choices?.[0]?.cost).toBe("About €9 a month");
});

it.each(["cloud", "paid", "home"])("shows the price in %s with its database", (place) => {
  const { question, row } = prepareAs("lea", "component", {
    ...answers,
    stores: "database",
    place,
  });
  const chosen = question("place")?.choices?.find(({ value }) => value === place);
  expect(chosen?.cost).toBe(place === "paid" ? "About €12 a month" : "€0");
  expect(row("Cost")).toBe(chosen?.cost);
});

it("runs where there is no database, when another place keeps it", () => {
  const asked = { ...answers, stores: "database" };
  const cloud = { "web-app": 0 };
  const { written } = prepareAs("lea", "component", asked, typesAt({ ...everyOffer, cloud }));
  expect(written).toMatchObject({
    [file]: { runs: "cloud" },
    [`${shop}/resources/gift-cards-db.yaml`]: { runs: "paid" },
  });
  expect(prepareAs("lea", "component", asked, typesAt({ cloud })).obstacle?.title).toBe(
    "Nothing can hold this yet",
  );
});

it("adds a type that only its file knows, and makes with it the storage that has a usual size", () => {
  const changes = {
    "types/components/robot.yaml": {
      name: "API gateway",
      hint: "It guards the others.",
      order: 1,
      answers: false,
      places: { cloud: { cost: 2 } },
    },
    "types/resources/vault.yaml": {
      name: "Vault",
      hint: "For what nobody else may read.",
      order: 9,
      suffix: "safe",
      loss: "It can be lost",
      settings: { gigabytes: { sizes: [3], usual: 3 } },
      places: { cloud: { cost: 1 } },
    },
  };
  const asked = { ...answers, what: "robot", stores: "vault" };
  const { question, choices, written, shown, row, done } = prepareAs(
    "lea",
    "component",
    asked,
    changes,
  );
  expect(question("what")?.choices).toContainEqual({
    value: "robot",
    text: "API gateway",
    hint: "It guards the others.",
  });
  expect(choices("stores")).toEqual(["nothing", "database", "file-storage", "vault"]);
  expect(shown?.summary).toBe("Add an API gateway called gift-cards to shop");
  expect(row("Cost")).toBe("About €3 a month");
  expect(done("Who can reach it")).toBeUndefined();
  expect(written).toMatchObject({
    [file]: { type: "robot" },
    [`${shop}/resources/gift-cards-safe.yaml`]: { type: "vault", gigabytes: 3 },
  });
});
