import { describe, expect, it } from "vitest";
import type { Document, Json } from "./documents.ts";
import { documents, shop, worldFor } from "./example.test-support.ts";
import type { Answers, Versions } from "./ports.ts";
import { type PathId, prepareIn } from "./prepare.ts";

type Changes = Record<string, Json | undefined>;

const versions = new Map<string, Versions>([
  [
    "code.example.com/lea/storefront",
    {
      live: { name: "delivery-dates", note: "Dates", revision: "r3" },
      previews: [
        {
          name: "gift-cards",
          note: "Gift cards",
          revision: "p1",
          works: true,
          checks: "passed",
          fits: true,
        },
        {
          name: "dark-menu",
          note: "Dark",
          revision: "p2",
          works: true,
          checks: "failed",
          fits: true,
        },
        { name: "slow", note: "Slow", revision: "p3", works: true, checks: "running", fits: true },
        {
          name: "white",
          note: "White",
          revision: "p4",
          works: false,
          checks: "passed",
          fits: true,
        },
        { name: "old", note: "Old", revision: "p5", works: true, checks: "passed", fits: false },
      ],
      older: [
        { name: "new-footer", note: "Footer", revision: "r2" },
        { name: "faster-images", note: "Images", revision: "r1" },
      ],
    },
  ],
]);

function prepare(
  who: string,
  path: PathId,
  answers: Answers = {},
  changes: Changes = {},
  today = "2026-12-29",
) {
  const world = { ...worldFor(who, changes, today), versions };
  const { preparation, press } = prepareIn(world, path, answers);
  const fault = (key: string) => preparation.questions.find((one) => one.key === key)?.fault;
  const choices = (key: string) =>
    preparation.questions.find((one) => one.key === key)?.choices?.map(({ value }) => value);
  const written = press?.edit.kind === "write" ? press.edit.documents : undefined;
  return { ...preparation, press, fault, choices, written };
}

const paidShop: Document = {
  owner: "lea",
  members: { sam: "change" },
  privacy: "public",
  runs: "paid",
};
const homeShop: Document = { owner: "lea", members: {}, privacy: "home", runs: "home" };
const retired = { on: "2026-12-01", until: "2026-12-31", by: "lea" };
const document = (path: string) => documents().get(path) as Document;

describe("every path", () => {
  it("shows its questions with what is already chosen, and is not ready until they are answered", () => {
    const { questions, ready, press, fault } = prepare("sam", "project");
    expect(questions.map(({ key }) => key)).toEqual(["name", "audience", "need", "home", "place"]);
    expect(fault("name")).toBe("Write a name, for example garden.");
    expect([ready, press]).toEqual([false, undefined]);
  });

  it("refuses an answer to a question that is not asked, rather than forget it", () => {
    const found = prepare("sam", "project", { name: "garden", audience: "everyone", home: "yes" });
    expect(found.obstacle?.title).toBe("Nobody asked for home");
    expect(found.press).toBeUndefined();
  });

  it("changes what it shows when what it would write changes", () => {
    const seen = (name: string) => prepare("sam", "project", { name }).seen;
    expect(seen("garden")).not.toBe(seen("yard"));
    expect(seen("garden")).toBe(seen("garden"));
  });
});

describe("Start a project", () => {
  it("writes one file, with its owner, its privacy and where it runs", () => {
    const { written, changes, ready, undo } = prepare("lea", "project", { name: "garden" });
    expect(ready).toBe(true);
    expect(written).toEqual({
      "projects/garden/project.yaml": {
        owner: "lea",
        members: {},
        privacy: "private",
        runs: "cloud",
      },
    });
    expect(changes).toContainEqual({ name: "Has", value: "A preview for each branch, and Live" });
    expect(undo).toEqual({
      text: "Retire it",
      path: "retire",
      answers: { what: "project:garden" },
    });
  });

  it("keeps at home what must stay there, and makes it private to home", () => {
    const { written } = prepare("sam", "project", { name: "garden", home: "yes" });
    expect(written).toMatchObject({
      "projects/garden/project.yaml": { privacy: "home", runs: "home" },
    });
    const elsewhere = prepare("sam", "project", { name: "garden", home: "yes", place: "cloud" });
    expect(elsewhere.fault("place")).toBe("Cloudflare: It would leave your home.");
  });

  it("runs beside the project it talks to", () => {
    const { written } = prepare(
      "sam",
      "project",
      { name: "garden", need: "project", with: "shop" },
      { [`${shop}/project.yaml`]: paidShop },
    );
    expect(written).toMatchObject({ "projects/garden/project.yaml": { runs: "paid" } });
  });

  it("warns that an open project at home needs the internet there", () => {
    const { warnings } = prepare("sam", "project", {
      name: "garden",
      audience: "everyone",
      need: "devices",
    });
    expect(warnings).toHaveLength(1);
  });

  it("refuses a name that is taken, also by a retired project or by one that cannot be read", () => {
    const blog = { ...document("projects/blog/project.yaml"), retired };
    const changes = { "projects/blog/project.yaml": blog, "projects/lost/components/x.yaml": {} };
    expect(prepare("lea", "project", { name: "blog" }, changes).fault("name")).toContain(
      "exists already",
    );
    expect(prepare("lea", "project", { name: "lost" }, changes).fault("name")).toContain(
      "exists already",
    );
  });

  it("stops at the number of projects a person can have, retired ones aside", () => {
    const yard = { owner: "kim", members: {}, privacy: "private", runs: "cloud" };
    expect(
      prepare("kim", "project", {}, { "projects/yard/project.yaml": yard }).obstacle?.text,
    ).toContain("You have 1 of the 1 projects");
    const { ready } = prepare(
      "kim",
      "project",
      { name: "garden" },
      { "projects/yard/project.yaml": { ...yard, retired } },
    );
    expect(ready).toBe(true);
  });
});

describe("Add a component", () => {
  const answers = {
    project: "shop",
    what: "web-app",
    name: "gift-cards",
    source: "https://code.example.com/lea/gift-cards.git",
  };

  it("writes the component beside the rest of its project", () => {
    const { written, ready, changes } = prepare("lea", "component", answers);
    expect(ready).toBe(true);
    expect(written).toEqual({
      [`${shop}/components/gift-cards.yaml`]: {
        type: "web-app",
        repository: "code.example.com/lea/gift-cards",
        runs: "cloud",
        uses: [],
      },
    });
    expect(changes).toContainEqual({ name: "Goes live", value: "At once, from the main branch" });
  });

  it("makes the database with it, in the same change", () => {
    const { written } = prepare("lea", "component", { ...answers, stores: "database" });
    expect(Object.keys(written ?? {})).toEqual([
      `${shop}/components/gift-cards.yaml`,
      `${shop}/resources/gift-cards-db.yaml`,
    ]);
    expect(written).toMatchObject({
      [`${shop}/components/gift-cards.yaml`]: { uses: ["gift-cards-db"] },
    });
  });

  it("runs a ready-made image somewhere that can", () => {
    const { written, press } = prepare("lea", "component", {
      ...answers,
      from: "image",
      source: "images.example.com/lea/gift-cards:1.0.0",
    });
    expect(written).toMatchObject({
      [`${shop}/components/gift-cards.yaml`]: {
        image: "images.example.com/lea/gift-cards:1.0.0",
        runs: "paid",
      },
    });
    expect(press?.pressed.done.title).toBe("gift-cards runs on Test");
  });

  it.each([
    ["repository", "", "Paste the address of the repository."],
    [
      "repository",
      "gift-cards",
      "Write a full address, for example code.example.com/lea/gift-cards.",
    ],
    [
      "repository",
      "code.example.com/../x",
      "Write a full address, for example code.example.com/lea/gift-cards.",
    ],
    [
      "image",
      "nginx",
      "Write the name of the image with its version, for example images.example.com/lea/gift-cards:1.0.0.",
    ],
    ["image", "images.example.com/lea/x:latest", "Choose a version: “latest” changes by itself."],
  ])("refuses the %s “%s”", (from, source, fault) => {
    expect(prepare("lea", "component", { ...answers, from, source }).fault("source")).toBe(fault);
  });

  it("stops above the limit of the owner, also when a member adds it", () => {
    const changes = {
      [`${shop}/project.yaml`]: paidShop,
      "people/lea.yaml": { limits: { projects: 5, cost: 10 } },
    };
    const asked = { ...answers, stores: "database", place: "paid" };
    expect(prepare("lea", "component", asked, changes)).toMatchObject({
      ready: false,
      obstacle: { title: "This is above your limit" },
      checks: expect.arrayContaining([
        { state: "bad", text: "€0 now, €12 after. The limit is €10 a month" },
      ]),
    });
    expect(prepare("sam", "component", asked, changes).obstacle?.title).toBe(
      "This is above the limit of lea",
    );
  });

  it("asks for another name when its storage would take one that exists", () => {
    const { obstacle, ready } = prepare("lea", "component", {
      ...answers,
      name: "shop",
      stores: "database",
    });
    expect(obstacle?.title).toBe("shop-db exists already");
    expect(ready).toBe(false);
  });

  it("offers only the projects that a person may change", () => {
    expect(prepare("sam", "component").choices("project")).toEqual(["atrium", "blog", "shop"]);
    expect(prepare("kim", "component").obstacle).toMatchObject({
      title: "You can look at shop, not change it",
      text: "Ask lea, who owns shop.",
    });
    expect(prepare("noa", "component").obstacle?.title).toBe("First, start a project");
  });

  it("names the file to correct when a project cannot be read", () => {
    const changes = { [`${shop}/components/orders.yaml`]: { type: "robot", runs: "cloud" } };
    expect(prepare("lea", "component", answers, changes).obstacle?.title).toBe(
      "shop cannot be read",
    );
    expect(prepare("sam", "component", answers, changes).fault("project")).toContain(
      "orders.yaml cannot be read",
    );
  });
});

describe("Add a resource", () => {
  it("writes the resource and connects the components, keeping what else is in their files", () => {
    const storefront = { ...document(`${shop}/components/storefront.yaml`), note: "by hand" };
    const { written } = prepare(
      "lea",
      "resource",
      { project: "shop", what: "queue", use: ["storefront"] },
      { [`${shop}/components/storefront.yaml`]: storefront },
    );
    expect(written).toEqual({
      [`${shop}/resources/shop-queue.yaml`]: { type: "queue", runs: "cloud" },
      [`${shop}/components/storefront.yaml`]: { ...storefront, uses: ["shop-queue"] },
    });
  });

  it("connects to the one that exists, without a cost, and says that it cannot be undone", () => {
    const { written, choices, undo } = prepare("lea", "resource", {
      project: "shop",
      use: ["storefront"],
    });
    expect(choices("how")).toEqual(["shop-db", "new"]);
    expect(choices("use")).toEqual(["storefront"]);
    expect(Object.keys(written ?? {})).toEqual([`${shop}/components/storefront.yaml`]);
    expect(undo).toHaveProperty("never");
  });

  it("gives a second one its own name", () => {
    const { written } = prepare("lea", "resource", {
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
    expect(prepare("lea", "resource", { project: "shop", what: "cache" }).fault("use")).toBe(
      "Choose at least one component.",
    );
    expect(prepare("sam", "resource", { project: "blog", what: "cache" }).ready).toBe(true);
  });

  it("says why no place can hold it", () => {
    const platform = document("platform.yaml");
    const places = { cloud: { name: "Cloudflare", previews: true, offers: { "web-app": 0 } } };
    const { obstacle } = prepare(
      "sam",
      "resource",
      { project: "blog" },
      { "platform.yaml": { ...platform, places } },
    );
    expect(obstacle).toEqual({
      title: "No place can run this",
      text: "Cloudflare: It has no database yet.",
    });
  });
});

describe("Open an endpoint", () => {
  it("proposes an address, open to the platform", () => {
    const { written, warnings, undo } = prepare("lea", "endpoint", { what: "orders" });
    expect(written).toEqual({
      [`${shop}/endpoints/orders.example.com.yaml`]: { to: "orders", "open-to": "platform" },
    });
    expect(warnings).toEqual([]);
    expect(undo).toMatchObject({
      path: "reach",
      answers: { what: "orders.example.com", who: "nobody" },
    });
  });

  it("opens to everyone only what is public, and warns", () => {
    expect(prepare("lea", "endpoint", { what: "orders", who: "internet" }).warnings).toHaveLength(
      1,
    );
    const closed = { [`${shop}/project.yaml`]: { ...paidShop, privacy: "private" } };
    expect(
      prepare("lea", "endpoint", { what: "orders", who: "internet" }, closed).fault("who"),
    ).toBe("shop is not public, so it cannot open to everyone.");
    const home = prepare(
      "lea",
      "endpoint",
      { what: "orders", who: "sign-in" },
      { [`${shop}/project.yaml`]: homeShop },
    );
    expect(home.fault("who")).toContain("stays at home");
    expect(home.questions.find(({ key }) => key === "name")?.value).toBe("orders.home.example.com");
  });

  it.each([
    ["example.com", undefined],
    ["shop.example.com", "shop.example.com is taken. Choose another address."],
    ["shop.other.org", "Atrium can only open addresses under example.com."],
    ["notexample.com", "Atrium can only open addresses under example.com."],
    ["Shop", "Write a full address, for example orders.example.com."],
    ["../x.example.com", "Write a full address, for example orders.example.com."],
  ])("checks the address %s", (name, fault) => {
    expect(prepare("lea", "endpoint", { what: "orders", name }).fault("name")).toBe(fault);
  });

  it("opens again an address that was closed in the same project, not in another one", () => {
    const closed = { to: "storefront", "open-to": "nobody" };
    const changes = { [`${shop}/endpoints/shop.example.com.yaml`]: closed };
    const asked = { what: "orders", name: "shop.example.com" };
    expect(prepare("lea", "endpoint", asked, changes).ready).toBe(true);
    expect(
      prepare("sam", "endpoint", { ...asked, what: "atrium" }, changes).fault("name"),
    ).toContain("is taken");
  });

  it("needs something that answers", () => {
    const none = {
      [`${shop}/components/storefront.yaml`]: undefined,
      [`${shop}/components/orders.yaml`]: undefined,
      [`${shop}/endpoints/shop.example.com.yaml`]: undefined,
    };
    expect(prepare("lea", "endpoint", {}, none).obstacle?.title).toBe("First, add a component");
  });
});

describe("Change who can reach it", () => {
  it("closes an address, says for whom it stops, and can open it again", () => {
    const { written, warnings, undo } = prepare("lea", "reach", {
      what: "shop.example.com",
      who: "nobody",
    });
    expect(written).toEqual({
      [`${shop}/endpoints/shop.example.com.yaml`]: { to: "storefront", "open-to": "nobody" },
    });
    expect(warnings).toEqual(["shop.example.com stops working for everyone on the internet."]);
    expect(undo).toEqual({
      text: "Open it again",
      path: "endpoint",
      answers: { what: "storefront", name: "shop.example.com", who: "internet" },
    });
  });

  it("wants something else than today", () => {
    expect(prepare("lea", "reach").fault("who")).toBe("Choose who can reach it.");
    expect(prepare("lea", "reach", { who: "internet" }).fault("who")).toBe(
      "Choose something else than today.",
    );
  });
});

describe("Put it live", () => {
  it("merges exactly the preview that was looked at, on what is live now", () => {
    const { press, undo, ready } = prepare("lea", "live");
    expect(ready).toBe(true);
    expect(press?.edit).toEqual({
      kind: "live",
      repository: "code.example.com/lea/storefront",
      preview: "gift-cards",
      revision: "p1",
      live: "r3",
    });
    expect(undo).toMatchObject({ path: "back", answers: { what: "storefront", version: "r3" } });
  });

  it.each([
    ["dark-menu", "A check failed."],
    ["slow", "Its checks are still running."],
    ["white", "Its preview does not work."],
    ["old", "It does not fit with what is live now."],
  ])("refuses %s, and says why", (version, fault) => {
    expect(prepare("lea", "live", { version }).fault("version")).toBe(fault);
  });

  it("says when nothing is ready", () => {
    expect(
      prepare("sam", "live", {}, { [`${shop}/project.yaml`]: { ...paidShop, members: {} } })
        .obstacle,
    ).toEqual({
      title: "Nothing is ready",
      text: "No preview is waiting to go live.",
    });
  });
});

describe("Go back a version", () => {
  it("goes back to the version before, or to an older one", () => {
    expect(prepare("lea", "back").press?.edit).toEqual({
      kind: "back",
      repository: "code.example.com/lea/storefront",
      revision: "r2",
      live: "r3",
    });
    expect(prepare("lea", "back", { version: "r1" }).summary).toBe(
      "Take storefront back to faster-images",
    );
  });

  it("says that data does not go back with it", () => {
    const storefront = { ...document(`${shop}/components/storefront.yaml`), uses: ["shop-db"] };
    expect(
      prepare("lea", "back", {}, { [`${shop}/components/storefront.yaml`]: storefront }).warnings,
    ).toHaveLength(1);
  });

  it("refuses a component that had one version only", () => {
    expect(prepare("lea", "back", { what: "orders" }).fault("what")).toBe(
      "orders has had only one version on Live.",
    );
  });
});

describe("Retire something", () => {
  it("marks it, keeps its data for as long as the platform says, and tells what stops", () => {
    const { written, warnings, changes, undo } = prepare("lea", "retire", { what: "storefront" });
    expect(written).toEqual({
      [`${shop}/components/storefront.yaml`]: {
        ...document(`${shop}/components/storefront.yaml`),
        retired: { on: "2026-12-29", until: "2027-01-28", by: "lea" },
      },
    });
    expect(warnings).toEqual(["shop.example.com stops for everyone on the internet."]);
    expect(changes).toContainEqual({ name: "Its data", value: "Kept until 28 January 2027" });
    expect(undo).toEqual({ text: "Bring it back", path: "bring", answers: { what: "storefront" } });
  });

  it("does not choose for you", () => {
    const { fault, ready } = prepare("lea", "retire");
    expect(fault("what")).toBe("Choose what you want to retire.");
    expect(ready).toBe(false);
  });

  it("says who uses a resource, and what stops with a project", () => {
    expect(prepare("lea", "retire", { what: "shop-db" }).warnings).toEqual([
      "orders uses it, and will fail.",
    ]);
    expect(prepare("lea", "retire", { what: "project:shop" }).warnings).toEqual([
      "shop.example.com stops for everyone on the internet.",
      "orders, storefront and shop-db stop.",
    ]);
  });

  it("leaves a project to its owner, and Atrium to nobody", () => {
    expect(prepare("sam", "retire", { what: "project:shop" }).fault("what")).toBe(
      "Only lea, who owns shop, can retire it.",
    );
    expect(prepare("sam", "retire", { what: "shop-db" }).ready).toBe(true);
    for (const what of ["atrium", "project:atrium"]) {
      expect(prepare("sam", "retire", { what }).fault("what")).toBe(
        "The platform does not let anyone retire atrium from Atrium.",
      );
    }
  });
});

describe("Bring it back", () => {
  const blog = document("projects/blog/project.yaml");
  const gone = { "projects/blog/project.yaml": { ...blog, retired } };

  it("takes the mark away and nothing else, until the last day", () => {
    const { written } = prepare("sam", "bring", { what: "project:blog" }, gone, "2026-12-31");
    expect(written).toEqual({ "projects/blog/project.yaml": blog });
    expect(prepare("sam", "bring", {}, gone, "2027-01-01").obstacle?.title).toBe(
      "Nothing is retired",
    );
  });

  it("counts against the limits again", () => {
    const yard = { owner: "kim", members: {}, privacy: "private", runs: "paid" };
    const service = { type: "service", image: "a.example/b:1", runs: "paid" };
    const changes = {
      "projects/yard/project.yaml": { ...yard, retired },
      "projects/yard/components/one.yaml": service,
      "projects/yard/components/two.yaml": service,
      "people/kim.yaml": { limits: { projects: 1, cost: 5 } },
    };
    expect(prepare("kim", "bring", { what: "project:yard" }, changes).obstacle?.title).toBe(
      "This is above your limit",
    );
    expect(
      prepare(
        "kim",
        "bring",
        { what: "project:yard" },
        { ...changes, "projects/field/project.yaml": yard },
      ).obstacle?.title,
    ).toBe("You have reached your limit");
  });

  it("brings a component back only once its project is back", () => {
    const changes = {
      ...gone,
      "projects/blog/components/site.yaml": {
        type: "web-app",
        repository: "a.example/b/c",
        runs: "cloud",
        retired,
      },
    };
    expect(prepare("sam", "bring", { what: "project:blog" }, changes).choices("what")).toEqual([
      "project:blog",
    ]);
  });
});
