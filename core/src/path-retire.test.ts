import { describe, expect, it } from "vitest";
import { shop, worldFor } from "./example.test-support.ts";
import {
  type Changes,
  documentOf,
  limited,
  paidShop,
  prepareAs,
  retired,
} from "./example-paths.test-support.ts";

const file = `${shop}/components/storefront.yaml`;

describe("Retire something", () => {
  it("marks it, tells what stops, and can bring it back until the last day", () => {
    const { written, warnings, row, undo, shown } = prepareAs("lea", "retire", {
      what: "storefront",
    });
    expect(written).toEqual({
      [file]: {
        ...documentOf(file),
        retired: { since: "2026-12-29", until: "2027-01-28", by: "lea" },
      },
    });
    expect(warnings).toEqual(["shop.example.com stops for everyone on the internet."]);
    expect(row("Stops now")).toBe("storefront");
    expect(row("Goes on running")).toBeUndefined();
    expect(row("Cost")).toBe("Nothing changes");
    expect(row("Its data")).toBe("It has none");
    expect(row("To change your mind")).toBe("Bring it back until 28 January 2027");
    expect(shown?.toType).toBe("storefront");
    expect(undo).toEqual({ text: "Bring it back", path: "bring", answers: { what: "storefront" } });
  });

  it("says that the storage of a component goes on, and what the project keeps", () => {
    const orders = prepareAs("lea", "retire", { what: "orders" });
    expect([orders.row("Its data"), orders.row("Goes on running")]).toEqual([
      "It stays where it is",
      "shop-db",
    ]);
    const { row, press } = prepareAs("lea", "retire", { what: "project:shop" });
    expect(row("Its data")).toBe("shop-db is kept until 28 January 2027");
    expect(row("Stops now")).toBe("orders, storefront and shop-db");
    expect(press?.pressed.steps[0]).toBe("Its data is put aside");
  });

  it("says how much less it costs", () => {
    const { row } = prepareAs(
      "lea",
      "retire",
      { what: "storefront" },
      { [file]: { ...documentOf(file), runs: "paid" } },
    );
    expect(row("Cost")).toBe("About €3 a month less");
  });

  it("does not choose for you", () => {
    const { fault, state } = prepareAs("lea", "retire");
    expect(fault("what")).toBe("Choose what you want to retire.");
    expect(state).toBe("asking");
  });

  it("says who uses a resource, and what stops with a project", () => {
    expect(prepareAs("lea", "retire", { what: "shop-db" }).warnings).toEqual([
      "orders uses it, and will not reach it any more.",
    ]);
    expect(prepareAs("lea", "retire", { what: "project:shop" }).warnings).toEqual([
      "shop.example.com stops for everyone on the internet.",
    ]);
  });

  it("does not count what is retired or closed already", () => {
    const changes = {
      [`${shop}/components/orders.yaml`]: {
        ...documentOf(`${shop}/components/orders.yaml`),
        retired,
      },
      [`${shop}/endpoints/shop.example.com.yaml`]: { to: "storefront", openTo: "nobody" },
    };
    expect(prepareAs("lea", "retire", { what: "shop-db" }, changes)).toMatchObject({
      warnings: [],
      checks: [{ state: "ok", text: "Nothing else uses it" }],
    });
    const project = prepareAs("lea", "retire", { what: "project:shop" }, changes);
    expect([project.warnings, project.row("Stops now")]).toEqual([[], "storefront and shop-db"]);
  });

  it("says what happens to data that was retired before, and to a queue", () => {
    const path = `${shop}/resources/shop-db.yaml`;
    const held = {
      [path]: { ...documentOf(path), retired },
      [`${shop}/resources/shop-queue.yaml`]: { type: "queue", runs: "cloud" },
    };
    expect(prepareAs("lea", "retire", { what: "project:shop" }, held).row("Its data")).toBe(
      "shop-db is retired already, and kept until 31 December 2026. What shop-queue holds can be lost",
    );
  });

  it.each(["queue", "cache", "event-stream"])("says that what a %s holds can be lost", (type) => {
    const held = { [`${shop}/resources/shop-news.yaml`]: { type, runs: "cloud" } };
    expect(prepareAs("lea", "retire", { what: "shop-news" }, held).row("Its data")).toBe(
      "What shop-news holds can be lost",
    );
  });

  it("keeps the settings that only one provider has", () => {
    const path = `${shop}/resources/shop-db.yaml`;
    const provider = { cloud: { door: { host: "db.example.com" } } };
    const held = { [path]: { ...documentOf(path), provider } };
    const { written } = prepareAs("lea", "retire", { what: "shop-db" }, held);
    const gone = written?.[path] ?? {};
    expect(gone).toMatchObject({ provider, retired: { by: "lea" } });
    const back = prepareAs("lea", "bring", { what: "shop-db" }, { [path]: gone });
    expect(back.written?.[path]).toMatchObject({ provider });
  });

  it("warns that the limit may stand in the way back", () => {
    const warnings = (cost: number) =>
      prepareAs(
        "lea",
        "retire",
        { what: "storefront" },
        { [file]: { ...documentOf(file), runs: "paid" }, "people/lea.yaml": limited(1, cost) },
      ).warnings;
    expect(warnings(3)).toHaveLength(1);
    expect(warnings(2)).toContain(
      "You can bring it back only once you are within the limit again.",
    );
  });

  it("warns about the way back only when something stands in it", () => {
    const warnings = (what: string, projects: number, cost: number, changes = {}, who = "lea") =>
      prepareAs(who, "retire", { what }, { "people/lea.yaml": limited(projects, cost), ...changes })
        .warnings;
    const again = "within the limit again.";
    const about = (found: string[] | undefined) => found?.filter((one) => one.includes("bring it"));
    const garden = { "projects/garden/project.yaml": paidShop };
    const paid = { [file]: { ...documentOf(file), runs: "paid" } };
    expect(about(warnings("storefront", 1, 0, garden))).toEqual([]);
    expect(about(warnings("project:shop", 2, 0, garden))).toEqual([]);
    expect(about(warnings("project:shop", 1, 0, garden))).toEqual([expect.stringContaining(again)]);
    expect(about(warnings("storefront", 5, 2, paid, "sam"))).toEqual([
      `You can bring it back only once lea is ${again}`,
    ]);
    const broken = { ...paid, "projects/garden/project.yaml": { owner: "lea" } };
    expect(about(warnings("storefront", 5, 20, broken))).toEqual([
      "You can bring it back only once this is corrected: projects/garden/project.yaml has a mistake.",
    ]);
    const closed = { [`${shop}/project.yaml`]: { ...paidShop, privacy: "private" } };
    expect(about(warnings("storefront", 5, 20, closed))).toEqual([
      "You cannot bring it back as it is now: shop.example.com would open to too many people.",
    ]);
  });

  it("does not ask to correct a file when nothing is counted", () => {
    const broken = {
      "projects/garden/project.yaml": { ...paidShop, privacy: "private" },
      "projects/garden/components/x.yaml": { type: "robot" },
    };
    const { warnings } = prepareAs("lea", "retire", { what: "project:shop" }, broken);
    expect(warnings).toEqual(["shop.example.com stops for everyone on the internet."]);
  });

  it("asks for the name of a project alone", () => {
    expect(prepareAs("lea", "retire", { what: "project:shop" }).shown?.toType).toBe("shop");
  });

  it("leaves a project to its owner, and Atrium to nobody", () => {
    expect(prepareAs("sam", "retire", { what: "project:shop" }).fault("what")).toBe(
      "Only lea, who owns shop, can retire it.",
    );
    expect(prepareAs("sam", "retire", { what: "shop-db" }).state).toBe("ready");
    expect(prepareAs("sam", "retire", { what: "project:atrium" }).fault("what")).toBe(
      "The platform does not let anyone retire anything of atrium from Atrium.",
    );
    expect(prepareAs("sam", "retire", { what: "atrium" }).fault("what")).toContain(
      "anything of atrium",
    );
  });

  it("says why there is nothing to retire", () => {
    const { obstacle } = prepareAs(
      "sam",
      "retire",
      {},
      {
        "projects/blog/project.yaml": undefined,
        [`${shop}/project.yaml`]: { ...paidShop, members: {} },
      },
    );
    expect(obstacle).toEqual({
      title: "There is nothing you can retire",
      text: "The platform does not let anyone retire anything of atrium from Atrium.",
    });
    expect(prepareAs("kim", "retire").obstacle?.title).toBe("You can look, not change");
  });
});

describe("Bring it back", () => {
  const blog = documentOf("projects/blog/project.yaml");
  const gone = { "projects/blog/project.yaml": { ...blog, retired } };

  it("says that an empty project comes back, and nothing that is not there", () => {
    const { row, press, warnings } = prepareAs("sam", "bring", { what: "project:blog" }, gone);
    expect([row("Starts again"), row("Its data"), warnings]).toEqual(["blog", undefined, []]);
    expect(press?.pressed).toMatchObject({ steps: ["The change is applied", "blog starts"] });
    expect(press?.pressed.done.rows).toEqual([]);
    expect(prepareAs("sam", "retire", { what: "project:blog" }).row("Stops now")).toBe("blog");
  });

  it("gives the data back as it was", () => {
    const path = `${shop}/resources/shop-db.yaml`;
    const database = { [path]: { ...documentOf(path), retired } };
    const { row, press } = prepareAs("lea", "bring", { what: "shop-db" }, database);
    expect(row("Its data")).toBe("shop-db, as it was");
    expect(press?.pressed.done.rows).toEqual([{ name: "Its data", value: "All there" }]);
  });

  it("takes the mark away and nothing else, until the last day", () => {
    const bring = (today: string) =>
      prepareAs("sam", "bring", { what: "project:blog" }, gone, { today });
    expect(bring("2026-12-31").written).toEqual({ "projects/blog/project.yaml": blog });
    expect(bring("2027-01-01").obstacle?.title).toBe("There is nothing to bring back");
  });

  it("is for who could retire it", () => {
    const shopGone = { [`${shop}/project.yaml`]: { ...paidShop, retired } };
    expect(prepareAs("sam", "bring", {}, shopGone).obstacle?.title).toBe(
      "There is nothing to bring back",
    );
    expect(prepareAs("lea", "bring", {}, shopGone).choices("what")).toEqual(["project:shop"]);
    const partGone = { [file]: { ...documentOf(file), retired } };
    expect(prepareAs("sam", "bring", {}, partGone).choices("what")).toEqual(["storefront"]);
    expect(prepareAs("kim", "bring", {}, partGone).obstacle?.title).toBe(
      "There is nothing to bring back",
    );
  });

  it("warns about an address that opens again, and about what stays retired", () => {
    const changes = {
      [`${shop}/project.yaml`]: { ...paidShop, retired },
      [`${shop}/resources/shop-db.yaml`]: { type: "database", runs: "cloud", retired },
    };
    const { warnings, row } = prepareAs("lea", "bring", { what: "project:shop" }, changes);
    expect(row("Starts again")).toBe("orders and storefront");
    expect(row("Its data")).toBeUndefined();
    expect(row("Cost")).toBe("€0");
    expect(row("Opens again")).toBe("shop.example.com, to everyone on the internet");
    expect(warnings).toEqual([
      "Anyone in the world will be able to open shop.example.com, without signing in.",
      "shop-db stays retired. Bring it back too if you need it.",
    ]);
    const toTypeWhenOpenTo = (openTo: string) =>
      prepareAs(
        "lea",
        "bring",
        { what: "project:shop" },
        {
          ...changes,
          [`${shop}/endpoints/shop.example.com.yaml`]: { to: "storefront", openTo },
        },
      ).shown?.toType;
    expect(toTypeWhenOpenTo("internet")).toBe("shop");
    expect(toTypeWhenOpenTo("sign-in")).toBeUndefined();
  });

  it("does not bring back what has a file with a mistake", () => {
    const changes = { ...gone, "projects/blog/components/site.yaml": { type: "robot" } };
    expect(prepareAs("sam", "bring", {}, changes).obstacle).toMatchObject({
      title: "A file of blog has a mistake",
      detail: expect.stringContaining("site.yaml"),
    });
    const more = { ...changes, [file]: { ...documentOf(file), retired } };
    expect(prepareAs("sam", "bring", { what: "project:blog" }, more).fault("what")).toContain(
      "site.yaml has a mistake",
    );
  });

  it("counts against the limit of the owner, also when a member does it", () => {
    const changes = {
      [file]: { ...documentOf(file), runs: "paid", retired },
      "people/lea.yaml": limited(5, 2),
    };
    expect(prepareAs("sam", "bring", { what: "storefront" }, changes).obstacle?.title).toBe(
      "This is above the limit of lea",
    );
  });

  it("can be retired again", () => {
    expect(prepareAs("sam", "bring", { what: "project:blog" }, gone).undo).toEqual({
      text: "Retire it",
      path: "retire",
      answers: { what: "project:blog" },
    });
  });

  it("does not offer to bring back what is not kept any more", () => {
    const path = `${shop}/resources/shop-db.yaml`;
    const changes = {
      [`${shop}/project.yaml`]: { ...paidShop, retired },
      [path]: { ...documentOf(path), retired: { ...retired, until: "2026-12-20" } },
    };
    expect(prepareAs("lea", "bring", { what: "project:shop" }, changes).warnings).toContain(
      "shop-db is not kept any more, and cannot come back.",
    );
  });

  it("does not open an address to more people than the privacy allows now", () => {
    const changes = {
      [file]: { ...documentOf(file), retired },
      [`${shop}/project.yaml`]: { ...paidShop, privacy: "private" },
    };
    expect(prepareAs("lea", "bring", { what: "storefront" }, changes).obstacle).toMatchObject({
      title: "shop.example.com would open to too many people",
    });
  });

  it("counts against the limits again", () => {
    const yard = { owner: "kim", members: {}, privacy: "private", runs: "paid" };
    const service = { type: "service", image: "a.example/b:1", runs: "paid" };
    const changes = {
      "projects/yard/project.yaml": { ...yard, retired },
      "projects/yard/components/one.yaml": service,
      "projects/yard/components/two.yaml": service,
      "people/kim.yaml": limited(1, 5),
    };
    const title = (more = {}) =>
      prepareAs("kim", "bring", { what: "project:yard" }, { ...changes, ...more }).obstacle?.title;
    expect(title()).toBe("This is above your limit");
    expect(title({ "projects/field/project.yaml": yard })).toBe("You have reached your limit");
    expect(title({ "people/kim.yaml": limited(1, 6) })).toBeUndefined();
  });

  it("brings a component back only once its project is back", () => {
    const site = { type: "web-app", repository: "a.example/b/c", runs: "cloud", retired };
    const changes = { ...gone, "projects/blog/components/site.yaml": site };
    expect(prepareAs("sam", "bring", {}, changes).choices("what")).toEqual(["project:blog"]);
  });
});

describe("Storage that is retired", () => {
  const shopDb = `${shop}/resources/shop-db.yaml`;
  const paidDb = { type: "database", runs: "paid" };
  const spent = (changes: Changes, today = "2026-12-29") =>
    worldFor("lea", changes, today).spent("lea");

  it("counts for its owner until its data is deleted", () => {
    const kept = { [shopDb]: { ...paidDb, retired } };
    expect(spent({ [shopDb]: paidDb })).toBe(9);
    expect(spent(kept, "2026-12-31")).toBe(9);
    expect(spent(kept, "2027-01-01")).toBe(0);
  });

  it("counts too when its project is retired, and nothing else of it does", () => {
    const gone = {
      [`${shop}/project.yaml`]: { ...paidShop, retired },
      [shopDb]: paidDb,
      [file]: { ...documentOf(file), runs: "paid" },
    };
    expect(spent(gone)).toBe(9);
    expect(spent(gone, "2027-01-01")).toBe(0);
  });

  it("does not count again when its project is retired after its data was deleted", () => {
    const changes = {
      [`${shop}/project.yaml`]: { ...paidShop, retired: { ...retired, until: "2027-03-01" } },
      [shopDb]: { ...paidDb, retired },
    };
    expect(spent(changes, "2026-12-31")).toBe(9);
    expect(spent(changes, "2027-01-01")).toBe(0);
  });

  it("does not make room for more", () => {
    const changes = {
      [shopDb]: { ...paidDb, retired },
      "people/lea.yaml": limited(5, 10),
      "platform.yaml": { ...documentOf("platform.yaml"), resources: { database: "paid" } },
    };
    const more = { project: "shop", what: "database", use: ["storefront"] };
    expect(prepareAs("lea", "resource", more, changes).obstacle?.title).toBe(
      "This is above your limit",
    );
  });

  it("says when it stops to cost", () => {
    const retireIt = (what: string, changes: Changes) =>
      prepareAs("lea", "retire", { what }, changes).row("Cost");
    expect(retireIt("shop-db", { [shopDb]: paidDb })).toBe(
      "About €9 a month less after 28 January 2027",
    );
    expect(
      retireIt("project:shop", {
        [shopDb]: paidDb,
        [file]: { ...documentOf(file), runs: "paid" },
      }),
    ).toBe("About €3 a month less now, and about €9 a month less after 28 January 2027");
  });

  it("comes back for nothing more, also at the limit", () => {
    const changes = { [shopDb]: { ...paidDb, retired }, "people/lea.yaml": limited(5, 9) };
    const { state, row } = prepareAs("lea", "bring", { what: "shop-db" }, changes);
    expect(state).toBe("ready");
    expect(row("Cost")).toBe("Nothing more");
  });

  it("comes back with its project for only what stopped", () => {
    const changes = (most: number) => ({
      [`${shop}/project.yaml`]: { ...paidShop, retired },
      [shopDb]: paidDb,
      [file]: { ...documentOf(file), runs: "paid" },
      "people/lea.yaml": limited(5, most),
    });
    const back = (most: number) =>
      prepareAs("lea", "bring", { what: "project:shop" }, changes(most));
    expect(back(12).obstacle).toBeUndefined();
    expect(back(12).row("Cost")).toBe("About €3 a month more");
    expect(back(11).obstacle?.title).toBe("This is above your limit");
  });

  it("does not warn that its project cannot come back when only it costs", () => {
    const changes = { [shopDb]: paidDb, "people/lea.yaml": limited(5, 5) };
    const { warnings } = prepareAs("lea", "retire", { what: "project:shop" }, changes);
    expect(warnings?.filter((one) => one.includes("bring it back"))).toEqual([]);
  });

  it("does not warn that it cannot come back when only it costs", () => {
    const changes = { [shopDb]: paidDb, "people/lea.yaml": limited(5, 5) };
    expect(prepareAs("lea", "retire", { what: "shop-db" }, changes).warnings).toEqual([
      "orders uses it, and will not reach it any more.",
    ]);
  });
});
