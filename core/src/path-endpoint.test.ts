import { describe, expect, it } from "vitest";
import type { Document } from "./documents.ts";
import { shop } from "./example.test-support.ts";
import {
  documentOf,
  homeShop,
  paidShop,
  prepareAs,
  retired,
} from "./example-paths.test-support.ts";

const file = `${shop}/endpoints/shop.example.com.yaml`;
const openTo = (audience: string): Document => ({ to: "storefront", openTo: audience });

describe("Open an endpoint", () => {
  it("proposes an address, open to the platform", () => {
    const { written, warnings, undo, row } = prepareAs("lea", "endpoint", { what: "orders" });
    expect(written).toEqual({
      [`${shop}/endpoints/orders.example.com.yaml`]: { to: "orders", openTo: "platform" },
    });
    expect(warnings).toEqual([]);
    expect(row("Open to")).toBe("Everyone on the platform");
    expect(undo).toMatchObject({
      path: "reach",
      answers: { what: "orders.example.com", who: "nobody" },
    });
  });

  it("proposes another address when the first is taken", () => {
    const { question } = prepareAs(
      "sam",
      "endpoint",
      { what: "orders" },
      {
        "projects/atrium/endpoints/orders.example.com.yaml": { to: "atrium", openTo: "nobody" },
      },
    );
    expect(question("name")?.value).toBe("orders-2.example.com");
  });

  it("opens to everyone only what is public, and warns", () => {
    const wide = { what: "orders", who: "internet" };
    expect(prepareAs("lea", "endpoint", wide).warnings).toEqual([
      "Anyone in the world will be able to open orders.example.com, without signing in.",
    ]);
    expect(prepareAs("lea", "endpoint", wide).shown?.toType).toBe("orders.example.com");
    const known = { what: "orders", who: "sign-in" };
    expect(prepareAs("lea", "endpoint", known).shown?.toType).toBeUndefined();
    const closed = { [`${shop}/project.yaml`]: { ...paidShop, privacy: "private" } };
    expect(prepareAs("lea", "endpoint", wide, closed).fault("who")).toBe(
      "shop is not public, so it cannot open to everyone. Its owner can change the privacy in Git.",
    );
  });

  it("does not open a project that stays at home to the internet", () => {
    const changes = { [`${shop}/project.yaml`]: homeShop };
    const signIn = prepareAs("lea", "endpoint", { what: "orders", who: "sign-in" }, changes);
    expect(signIn.fault("who")).toContain("stays at home");
    const { question } = prepareAs("lea", "endpoint", { what: "orders" }, changes);
    expect(question("name")?.value).toBe("orders.home.example.com");
  });

  const format = "Write a full address, for example orders.example.com.";
  it.each([
    ["example.com", undefined],
    ["shop.example.com", "shop.example.com is taken. Choose another address."],
    ["shop.other.org", "Atrium can only open addresses under example.com."],
    ["notexample.com", "Atrium can only open addresses under example.com."],
    ["Shop", format],
    ["../x.example.com", format],
    ["-x.example.com", format],
    [`${"a.".repeat(121)}example.com`, undefined],
    [`${"a.".repeat(122)}example.com`, format],
  ])("checks the address %s", (name, fault) => {
    expect(prepareAs("lea", "endpoint", { what: "orders", name }).fault("name")).toBe(fault);
  });

  it("opens a closed address again in the same project, not in another one", () => {
    const changes = { [file]: { ...openTo("nobody"), note: "by hand" } };
    const asked = { what: "orders", name: "shop.example.com" };
    const { written, row } = prepareAs("lea", "endpoint", asked, changes);
    expect(written).toEqual({ [file]: { to: "orders", openTo: "platform", note: "by hand" } });
    expect([row("Opens again"), row("Led before to")]).toEqual(["shop.example.com", "storefront"]);
    expect(
      prepareAs("sam", "endpoint", { ...asked, what: "atrium" }, changes).fault("name"),
    ).toContain("is taken");
  });

  it("moves the address of a retired component", () => {
    const path = `${shop}/components/storefront.yaml`;
    const { state, warnings } = prepareAs(
      "lea",
      "endpoint",
      { what: "orders", name: "shop.example.com" },
      { [path]: { ...documentOf(path), retired } },
    );
    expect(state).toBe("ready");
    expect(warnings).toEqual(["storefront will not get this address back when you bring it back."]);
  });

  it("opens an address under any domain of the platform", () => {
    const platform = { ...documentOf("platform.yaml"), domains: ["example.com", "example.org"] };
    const { state } = prepareAs(
      "lea",
      "endpoint",
      { what: "orders", name: "orders.example.org" },
      { "platform.yaml": platform },
    );
    expect(state).toBe("ready");
  });

  it("says that the address leads to Test where nothing goes live yet", () => {
    const path = `${shop}/components/orders.yaml`;
    const row = (runs: string) =>
      prepareAs(
        "lea",
        "endpoint",
        { what: "orders" },
        { [path]: { ...documentOf(path), runs } },
      ).row("Leads to");
    expect([row("cloud"), row("paid")]).toEqual(["orders", "orders, on Test"]);
  });

  it("needs something that answers, and a domain", () => {
    const job = { type: "background-job", image: "a.example/b:1", runs: "cloud" };
    const none = {
      [`${shop}/components/storefront.yaml`]: job,
      [`${shop}/components/orders.yaml`]: job,
    };
    expect(prepareAs("lea", "endpoint", {}, none).obstacle?.title).toBe("First, add a component");
    const platform = { ...documentOf("platform.yaml"), domains: [] };
    expect(prepareAs("lea", "endpoint", {}, { "platform.yaml": platform }).obstacle?.title).toBe(
      "The platform has no domain yet",
    );
  });
});

describe("Change who can reach it", () => {
  it("closes an address, says for whom it stops, and can open it again", () => {
    const { written, warnings, undo } = prepareAs("lea", "reach", {
      what: "shop.example.com",
      who: "nobody",
    });
    expect(written).toEqual({ [file]: openTo("nobody") });
    const noted = { [file]: { ...openTo("internet"), note: "by hand" } };
    expect(prepareAs("lea", "reach", { who: "nobody" }, noted).written).toEqual({
      [file]: { ...openTo("nobody"), note: "by hand" },
    });
    expect(warnings).toEqual(["shop.example.com stops working for everyone on the internet."]);
    expect(undo).toEqual({
      text: "Open it again",
      path: "endpoint",
      answers: { what: "storefront", name: "shop.example.com", who: "internet" },
    });
  });

  it("says who loses it when it opens to fewer people, and not when it opens to more", () => {
    expect(prepareAs("lea", "reach", { who: "projects" }).warnings).toEqual([
      "shop.example.com stops working for everyone on the internet, except the other projects of lea.",
    ]);
    const narrow = { [file]: openTo("platform") };
    expect(prepareAs("lea", "reach", { who: "sign-in" }, narrow).warnings).toEqual([]);
    expect(prepareAs("lea", "reach", { who: "internet" }, narrow).warnings).toEqual([
      "Anyone in the world will be able to open shop.example.com, without signing in.",
    ]);
    const toType = (who: string) => prepareAs("lea", "reach", { who }, narrow).shown?.toType;
    expect(["internet", "sign-in", "nobody"].map(toType)).toEqual([
      "shop.example.com",
      undefined,
      undefined,
    ]);
  });

  it("promises no way back to what the privacy no longer allows", () => {
    const privateNow = { [`${shop}/project.yaml`]: { ...paidShop, privacy: "private" } };
    expect(prepareAs("lea", "reach", { who: "nobody" }, privateNow).undo).toEqual({
      never:
        "You cannot undo this. shop is not public, so it cannot open to everyone. Its owner can change the privacy in Git.",
    });
  });

  it("says that no address is open, or that there is no project", () => {
    const closed = { [file]: openTo("nobody") };
    expect(prepareAs("lea", "reach", {}, closed).obstacle?.title).toBe("No address is open");
    for (const path of ["reach", "endpoint"] as const) {
      expect(prepareAs("kim", path).obstacle?.title).toBe("You can look, not change");
    }
  });

  it("gives one reason for each audience that it refuses", () => {
    const privateNow = { [`${shop}/project.yaml`]: { ...paidShop, privacy: "private" } };
    const refused = (changes = {}) =>
      prepareAs("lea", "reach", {}, changes)
        .question("who")
        ?.refused?.map(({ value }) => value);
    expect(refused(privateNow)).toEqual(["internet"]);
    expect(refused({ ...privateNow, [file]: openTo("platform") })).toEqual([
      "platform",
      "internet",
    ]);
  });

  it("does not list the address of a retired component", () => {
    const path = `${shop}/components/storefront.yaml`;
    const gone = { [path]: { ...documentOf(path), retired } };
    expect(prepareAs("lea", "reach", {}, gone).obstacle?.title).toBe("No address is open");
  });

  it("promises no way back to a domain that the platform no longer has", () => {
    const platform = { ...documentOf("platform.yaml"), domains: ["example.org"] };
    const close = prepareAs("lea", "reach", { who: "nobody" }, { "platform.yaml": platform });
    expect(close.undo).toEqual({
      never: "You cannot undo this. shop.example.com is not an address that Atrium can open.",
    });
  });

  it("wants something else than today", () => {
    expect(prepareAs("lea", "reach").fault("who")).toBe("Choose who can reach it.");
    expect(prepareAs("lea", "reach", { who: "internet" }).fault("who")).toBe(
      "That is how it is today.",
    );
  });

  it("offers no address of a project that a person can only look at", () => {
    const blog = "projects/blog";
    const { choices } = prepareAs(
      "lea",
      "reach",
      {},
      {
        [`${blog}/project.yaml`]: {
          ...documentOf(`${blog}/project.yaml`),
          members: { lea: "look" },
        },
        [`${blog}/components/site.yaml`]: {
          type: "web-app",
          image: "a.example/b:1",
          runs: "cloud",
        },
        [`${blog}/endpoints/blog.example.com.yaml`]: { to: "site", openTo: "platform" },
      },
    );
    expect(choices("what")).toEqual(["shop.example.com"]);
  });
});

describe("An address that is not free to take", () => {
  const platform = {
    ...documentOf("platform.yaml"),
    reserved: ["example.com", "login.example.com"],
  };
  const kept = { "platform.yaml": platform };
  const open = (who: string, what: string, name: string, changes = {}) =>
    prepareAs(who, "endpoint", { what, name }, { ...kept, ...changes });

  it.each(["example.com", "login.example.com", "eu.login.example.com"])(
    "is %s, which the platform keeps",
    (name) => {
      expect(open("lea", "storefront", name).fault("name")).toBe(
        `The platform keeps ${name} for itself. Choose another address.`,
      );
    },
  );

  it("does not stop the others under a domain that the platform keeps", () => {
    expect(open("lea", "storefront", "gifts.example.com").state).toBe("ready");
  });

  it("is not proposed", () => {
    const path = `${shop}/components/login.yaml`;
    const login = { ...documentOf(`${shop}/components/orders.yaml`), repository: "a.example/b/c" };
    const { question } = prepareAs(
      "lea",
      "endpoint",
      { what: "login" },
      { ...kept, [path]: login },
    );
    expect(question("name")).toMatchObject({ value: "login-2.example.com" });
    expect(question("name")?.fault).toBeUndefined();
  });

  it("is one under the address of another project, but not under your own", () => {
    expect(open("sam", "atrium", "pay.shop.example.com").fault("name")).toBe(
      "shop.example.com belongs to another project, so only that project can open pay.shop.example.com.",
    );
    expect(open("lea", "storefront", "pay.shop.example.com").state).toBe("ready");
  });

  it("stays yours when another project has the one above it", () => {
    const own = {
      "projects/atrium/endpoints/pay.shop.example.com.yaml": { to: "atrium", openTo: "nobody" },
    };
    const again = { what: "atrium", name: "pay.shop.example.com", who: "platform" };
    expect(prepareAs("sam", "endpoint", again, own).state).toBe("ready");
  });

  it("stays with its project while its file has a mistake, with what is under it", () => {
    const wrong = {
      [`${shop}/endpoints/shop.example.com.yaml`]: { to: "storefront", openTo: "all" },
    };
    const under = { what: "atrium", name: "pay.shop.example.com" };
    expect(prepareAs("sam", "endpoint", under, wrong).fault("name")).toBeDefined();
  });

  it("is the one that projects at home share, and not what is under it", () => {
    expect(open("lea", "storefront", "home.example.com").fault("name")).toBe(
      "The platform keeps home.example.com for itself. Choose another address.",
    );
    const held = { "projects/atrium/endpoints/home.example.com.yaml": openTo("nobody") };
    const reserved = { ...documentOf("platform.yaml"), reserved: ["home.example.com"] };
    const changes = {
      ...held,
      "platform.yaml": reserved,
      [`${shop}/project.yaml`]: homeShop,
    };
    const { question } = prepareAs("lea", "endpoint", { what: "orders" }, changes);
    expect(question("name")).toMatchObject({ value: "orders.home.example.com" });
    expect(question("name")?.fault).toBeUndefined();
  });

  it("does not stop the others when a project has the domain itself", () => {
    const own = { [`${shop}/endpoints/example.com.yaml`]: openTo("internet") };
    expect(prepareAs("sam", "endpoint", { what: "atrium", name: "a.example.com" }, own).state).toBe(
      "ready",
    );
  });

  it("does not stop a domain of the platform that lies under it", () => {
    const platform = {
      ...documentOf("platform.yaml"),
      domains: ["apps.lab.example.com"],
      reserved: ["example.com"],
    };
    const above = { "projects/blog/endpoints/lab.example.com.yaml": openTo("nobody") };
    expect(
      prepareAs(
        "lea",
        "endpoint",
        { what: "orders" },
        { ...above, "platform.yaml": platform },
      ).question("name"),
    ).not.toHaveProperty("fault");
  });

  it("cannot be opened again by the undo once it is closed", () => {
    const own = { [`${shop}/endpoints/login.example.com.yaml`]: openTo("platform") };
    const close = prepareAs(
      "lea",
      "reach",
      { what: "login.example.com", who: "nobody" },
      { ...kept, ...own },
    );
    expect(close.undo).toEqual({
      never: "You cannot undo this. login.example.com is not an address that Atrium can open.",
    });
  });
});
