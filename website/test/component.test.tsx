import { filesOf } from "@atrium/core";
import { expect, it, vi } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { pressable } from "../src/testing.ts";
import { atrium, find, isAt, key, press, see, texts } from "./atrium.tsx";

const storefront = "/projects/shop/components/storefront";

const hrefOf = (root: ParentNode, words: string) => pressable(root, words).getAttribute("href");

const rowTo = (root: ParentNode, title: string) => {
  const rows = [...root.querySelectorAll<HTMLAnchorElement>("a.row")];
  const row = rows.find((one) => one.querySelector("strong")?.textContent === title);
  if (!row) throw new Error(`No row says "${title}", only ${rows.map((one) => one.textContent)}`);
  return row;
};

const noPress = (root: ParentNode, words: string) =>
  expect(texts(root, "a, button").filter((text) => text.trim().startsWith(words))).toEqual([]);

it("answers in short what it is, what is live, who opens it and what it costs", async () => {
  const root = atrium().visit(storefront);
  await see(root, "Web app in shop, on Cloudflare");
  expect(find(root, "h1").textContent).toBe("storefront");
  expect(hrefOf(root, "Back to shop")).toBe("/projects/shop");
  expect(rowTo(root, "delivery-dates is live").textContent).toContain("2 previews, 1 ready");
  expect(rowTo(root, "It uses shop-db").getAttribute("href")).toBe(`${storefront}/connections`);
  expect(root.textContent).not.toContain("is retired");
  expect(rowTo(root, "Everyone on the internet can open it").getAttribute("href")).toBe(
    "/projects/shop/endpoints/shop.example.com",
  );
  expect(rowTo(root, "€0 a month").getAttribute("href")).toBe("/projects/shop/cost");
  await see(root, "code.example.com/lea/storefront", "projects/shop/components/storefront.yaml");
});

it("lists the previews that wait, and leads to the versions", async () => {
  const root = atrium().visit(storefront);
  await see(root, "Waiting");
  expect(rowTo(root, "dark-menu").textContent).toContain("A check failed");
  press(root, "delivery-dates is live2 previews, 1 ready");
  await isAt(`${storefront}/versions`);
  await see(root, "Gift cards, and 3 fixes");
});

it("opens a tab at its own address, with the keys too", async () => {
  const root = atrium().visit(`${storefront}/connections`);
  await see(root, "What it uses");
  expect(find(root, "[aria-selected=true]").textContent).toBe("Connections");
  find(root, "[aria-selected=true]").focus();
  key("ArrowRight");
  await isAt(`${storefront}/changes`);
  key("Home");
  await isAt(storefront);
  expect(document.activeElement?.textContent).toBe("Overview");
});

it("puts only a preview that is ready live, and says why another one is not", async () => {
  const root = atrium().visit(`${storefront}/versions`);
  await see(root, "dark-menu", "A check failed. Correct it on its branch.");
  expect(texts(root, "a").filter((text) => text === "Put it live")).toHaveLength(1);
  expect(hrefOf(root, "Put it live")).toBe("/paths/live?what=storefront&version=c4");
  expect(
    [...root.querySelectorAll<HTMLAnchorElement>("article a")].map(({ href }) => href),
  ).toContain("https://gift-cards.preview.example.com/");
});

it("goes back to an older version", async () => {
  const root = atrium().visit(`${storefront}/versions`);
  await see(root, "delivery-dates", "new-footer");
  expect(hrefOf(root, "Go back to new-footer")).toBe("/paths/back?what=storefront&version=c2");
  expect(hrefOf(root, "Go back to faster-images")).toBe("/paths/back?what=storefront&version=c1");
});

it("shows a preview without an address, and offers nothing it cannot open", async () => {
  const root = atrium().visit("/projects/shop/components/orders/versions");
  await see(root, "stock", "Its checks are still running");
  noPress(root, "Open it");
  noPress(root, "Put it live");
});

it("leaves the versions to Git when it cannot show them", async () => {
  const root = atrium().visit("/projects/shop/components/mailer/versions");
  await see(root, "Atrium does not show the versions of mailer here", "mailer:1.3.0");
  press(root, "Overview");
  await see(root, "Background job in shop, on Google Cloud", "About €3 a month");
  expect(root.textContent).not.toContain("is live");
});

it("says what to do when the repository does not name the project", async () => {
  const { adapters, visit } = atrium();
  const { versions } = adapters.code;
  adapters.code.versions = async (repositories) => {
    const found = [...(await versions(repositories))];
    const belongsTo = { projects: [], file: "names.yaml" };
    return new Map(found.map(([name, one]) => [name, { ...one, belongsTo }]));
  };
  const root = visit(`${storefront}/versions`);
  await see(root, "does not name shop as its project. Add shop to names.yaml there first.");
  noPress(root, "Put it live");
});

it("reads the versions again when they could not be read, and keeps your place", async () => {
  const { adapters, visit } = atrium();
  const { versions } = adapters.code;
  adapters.code.versions = () => Promise.reject(new Error("no answer"));
  const root = visit(`${storefront}/versions`);
  await see(root, "could not read the versions");
  adapters.code.versions = versions;
  pressable(root, "Read again").focus();
  press(root, "Read again");
  await see(root, "gift-cards");
  await vi.waitFor(() => expect(document.activeElement?.textContent).toContain("gift-cards"));
  expect(document.activeElement).not.toBe(document.body);
});

it("shows what it uses and what leads to it", async () => {
  const root = atrium().visit(`${storefront}/connections`);
  await see(root, "What leads to it");
  expect(rowTo(root, "shop-db").getAttribute("href")).toBe("/projects/shop/resources/shop-db");
  expect(rowTo(root, "shop.example.com").textContent).toContain("Everyone on the internet");
  expect(hrefOf(root, "Add a resource")).toBe("/paths/resource?project=shop");
  expect(hrefOf(root, "Open an endpoint")).toBe("/paths/endpoint?what=storefront");
});

it("says that an address is closed", async () => {
  const { visit, walk } = atrium();
  await walk("reach", { what: "shop.example.com", who: "nobody" });
  const root = visit(`${storefront}/connections`);
  await see(root, "Closed");
  expect(rowTo(root, "shop.example.com").textContent).toContain("Nobody");
  press(root, "Overview");
  await see(root, "Only its own project can reach it");
});

it("offers no endpoint for what nobody calls", async () => {
  const root = atrium().visit("/projects/shop/components/mailer/connections");
  await see(root, "shop-queue", "No endpoint leads to it");
  noPress(root, "Open an endpoint");
  expect(root.textContent).not.toContain("can reach it");
});

it("offers nothing to who may only look", async () => {
  const root = atrium().visit("/projects/blog/components/site");
  await see(root, "first-notes is live");
  noPress(root, "Retire");
  press(root, "Versions");
  await see(root, "hello");
  noPress(root, "Go back to hello");
  press(root, "Connections");
  await see(root, "It uses nothing else");
  noPress(root, "Add a resource");
  noPress(root, "Open an endpoint");
});

it("lets everybody who may change it retire it", async () => {
  const lea = atrium().visit(storefront);
  await see(lea, "€0 a month");
  expect(hrefOf(lea, "Retire storefront")).toBe("/paths/retire?what=storefront");
  const sam = atrium({ person: "sam" }).visit(storefront);
  await see(sam, "€0 a month");
  expect(hrefOf(sam, "Retire storefront")).toBe("/paths/retire?what=storefront");
});

it("shows every change of it, and of what it is connected to, by day", async () => {
  const { visit, walk } = atrium();
  await walk("live", { what: "storefront", version: "c4" });
  await walk("resource", {
    project: "shop",
    what: "queue",
    how: "shop-queue",
    use: ["storefront"],
  });
  await walk("back", { what: "orders", version: "o1" }).catch(() => undefined);
  await walk("retire", { what: "mailer" });
  const root = visit(`${storefront}/changes`);
  await see(root, "Today", "Put gift-cards live on storefront", "Connect storefront to shop-queue");
  expect(texts(root, "a.row strong")).toHaveLength(2);
  expect(rowTo(root, "Put gift-cards live on storefront").getAttribute("href")).toMatch(
    /^\/changes\//,
  );
  expect(root.textContent).toContain("By you");
});

it("says so when nothing changed", async () => {
  await see(atrium().visit(`${storefront}/changes`), "Atrium knows no change of storefront yet");
});

it("shows the change that moves now, until it is done", async () => {
  const { visit, walk, finishChecks } = atrium({ checks: "wait" });
  const id = await walk("live", { what: "storefront", version: "c4" });
  const root = visit(storefront);
  await see(root, "Changing", "Put gift-cards live on storefront");
  finishChecks(id);
  await vi.waitFor(() => expect(root.textContent).toContain("gift-cards is live"), 4000);
  expect(root.textContent).not.toContain("Changing");
});

it("says why the last change stopped, and what still runs", async () => {
  const { visit, walk, finishChecks } = atrium({ checks: "wait" });
  const id = await walk("live", { what: "storefront", version: "c4" });
  finishChecks(id, "Tests");
  const root = visit(storefront);
  await see(
    root,
    "Change stopped",
    "The check “Tests” failed.",
    "Live went on running delivery-dates",
  );
  expect(hrefOf(root, "Find out why")).toBe(`/changes/${id}`);
});

it("says until when a retired component is kept, and brings it back", async () => {
  const { visit, walk } = atrium();
  await walk("retire", { what: "storefront" });
  const root = visit(storefront);
  await see(root, "storefront is retired", "You can bring it back until");
  expect(hrefOf(root, "Bring it back")).toBe("/paths/bring?what=storefront");
  noPress(root, "Retire storefront");
  expect(root.textContent).not.toContain("a month");
  press(root, "Versions");
  await see(root, "Nothing of it runs");
  press(root, "Connections");
  noPress(root, "Add a resource");
});

it("brings the whole project back when that is what is retired", async () => {
  const { visit, walk } = atrium();
  await walk("retire", { what: "project:shop" });
  const root = visit(storefront);
  await see(root, "shop is retired");
  expect(hrefOf(root, "Bring it back")).toBe("/paths/bring?what=project%3Ashop");
});

it("shows the mistake in its file", async () => {
  const path = "projects/shop/components/storefront.yaml";
  const root = atrium({
    documents: { ...documents, ...filesOf({ [path]: { type: "website" } }) },
  }).visit(storefront);
  await see(root, "Its file has a mistake", path, "Correct it in Git");
  expect(hrefOf(root, "Back to shop")).toBe("/projects/shop");
});

it("does not call a version live while nothing reports about it", async () => {
  const { visit, walk, adapters } = atrium();
  adapters.delivery.progress = async () => new Map();
  await walk("live", { what: "storefront", version: "c4" });
  const root = visit(`${storefront}/versions`);
  await see(root, "No word yet", "Nothing says yet whether it runs", "Live before");
  expect(root.textContent).not.toContain("Going live");
});

it("does not say that nothing runs when nobody can know", async () => {
  const { visit, walk, adapters } = atrium();
  adapters.delivery.progress = async () => new Map();
  await walk("live", { what: "storefront", version: "c4" });
  const { changes } = adapters.code;
  adapters.code.changes = async (asked) =>
    (await changes(asked)).map((change) => ({
      ...change,
      pressed: { ...change.pressed, path: "component" },
    }));
  const root = visit(`${storefront}/versions`);
  await see(root, "Nothing says yet whether it runs");
  expect(root.textContent).not.toContain("Nothing runs on Live");
});

it("says nothing is here for what does not exist or may not be seen", async () => {
  await see(atrium().visit("/projects/shop/components/nothing"), "Nothing here", "nothing");
  const root = atrium({ person: "ana" }).visit(storefront);
  await see(root, "Nothing here");
  expect(root.textContent).not.toContain("delivery-dates");
});

it("does not call a version live before it is, nor when it did not start", async () => {
  const { visit, walk, deliver } = atrium();
  const id = await walk("live", { what: "storefront", version: "c4" });
  deliver(id, { state: "building" });
  const root = visit(storefront);
  await see(root, "gift-cards is going live");
  expect(root.textContent).not.toContain("gift-cards is live");
  press(root, "Versions, needs a look");
  await see(root, "Going live");
  deliver(id, { state: "failed", while: "starting", error: "No answer", stillRuns: true });
  await vi.waitFor(() => expect(root.textContent).toContain("Did not go live"), 4000);
  press(root, "Overview");
  await see(
    root,
    "gift-cards did not go live",
    "No answer.",
    "Live went on running delivery-dates",
  );
});

it("puts what still runs on Live, and apart what did not start", async () => {
  const { visit, walk, deliver } = atrium();
  deliver(await walk("live", { what: "storefront", version: "c4" }), {
    state: "failed",
    while: "starting",
    error: "No answer",
    stillRuns: true,
  });
  const root = visit(`${storefront}/versions`);
  await see(root, "Did not go live");
  const layers = texts(root, ".version-stack li");
  expect(layers[0]).toContain("gift-cards");
  expect(layers[0]).toContain("Did not go live");
  expect(layers[1]).toContain("delivery-dates");
  expect(layers[1]).toContain("Live");
  expect(layers[1]).toContain("Go back to delivery-dates");
  expect(layers[2]).toContain("new-footer");
  press(root, "Overview");
  await see(root, "delivery-dates still runs");
});

it("calls nothing live when what ran before does not run any more", async () => {
  const { visit, walk, deliver } = atrium();
  deliver(await walk("live", { what: "storefront", version: "c4" }), {
    state: "failed",
    while: "starting",
    error: "No answer",
    stillRuns: false,
  });
  const root = visit(`${storefront}/versions`);
  await see(root, "Did not go live", "Nothing runs on Live now.");
  expect(texts(root, ".version-stack li")[1]).toContain("Earlier");
});

it("still knows that a version did not start after a check stopped the next one", async () => {
  const { visit, walk, deliver, finishChecks } = atrium({ checks: "wait" });
  const first = await walk("live", { what: "storefront", version: "c4" });
  finishChecks(first);
  deliver(first, { state: "failed", while: "starting", error: "No answer", stillRuns: true });
  finishChecks(await walk("back", { what: "storefront", version: "c2" }), "test");
  const root = visit(`${storefront}/versions`);
  await see(root, "Did not go live");
});

it("offers the way back first, as every other page does", async () => {
  const { visit, walk, deliver } = atrium();
  const id = await walk("live", { what: "storefront", version: "c4" });
  deliver(id, { state: "failed", while: "starting", error: "No answer", stillRuns: true });
  const helps = async (address: string) => {
    const root = visit(address);
    await see(root, "Not done: Put gift-cards live on storefront");
    return texts(root, ".card .actions a, .card .actions button");
  };
  const wanted = ["Go back to delivery-dates", "Find out why"];
  for (const address of ["/", "/projects/shop", storefront]) {
    expect([address, await helps(address)]).toEqual([address, wanted]);
  }
});

it("moves no version of a repository that somebody else uses too", async () => {
  const root = atrium({
    documents: {
      ...documents,
      ...filesOf({
        "projects/blog/components/window.yaml": {
          type: "web-app",
          repository: "code.example.com/lea/storefront",
          runs: "cloudflare",
          uses: [],
        },
      }),
    },
  }).visit(`${storefront}/versions`);
  await see(root, "gift-cards", "new-footer");
  noPress(root, "Put it live");
  noPress(root, "Go back to new-footer");
});

it("says that something it uses is retired", async () => {
  const { visit, walk } = atrium();
  await walk("retire", { what: "shop-db" });
  const root = visit(storefront);
  await see(root, "shop-db is retired, so storefront cannot reach it");
});

const failed = {
  state: "failed",
  while: "starting",
  error: "It did not start",
  stillRuns: true,
} as const;

it("never calls the version that did not start live, on the way back from it", async () => {
  const { visit, walk, deliver } = atrium();
  deliver(await walk("live", { what: "storefront", version: "c4" }), failed);
  const back = await walk("back", { what: "storefront", version: "c3" });
  for (const progress of [{ state: "building" }, failed] as const) {
    deliver(back, progress);
    const root = visit(`${storefront}/versions`);
    await see(root, "gift-cards");
    const layers = texts(root, ".version-stack li");
    expect(layers[0]).toContain("delivery-dates");
    expect(layers[0]).toContain("Live");
    expect(layers[1]).toContain("gift-cards");
    expect(layers[1]).toContain("Did not go live");
    press(root, "Overview");
    await see(root, "delivery-dates is live");
    expect(root.textContent).not.toContain("gift-cards still runs");
    expect(root.textContent).not.toContain("running gift-cards");
  }
});

it("does not call a first version live before it runs", async () => {
  const { visit, walk, deliver } = atrium();
  const cart = "/projects/shop/components/cart";
  const source = "code.example.com/lea/cart";
  const id = await walk("component", { project: "shop", name: "cart", source });
  deliver(id, { state: "building" });
  const moving = visit(cart);
  await see(moving, "first-version is going live", "Nothing runs on Live now");
  expect(moving.textContent).not.toContain("first-version is live");
  deliver(id, { ...failed, stillRuns: false });
  const stopped = visit(cart);
  await see(stopped, "first-version did not go live", "Nothing runs on Live now", "Change stopped");
});

it("still shows a version that failed after another change of the component", async () => {
  const { visit, walk, deliver } = atrium();
  deliver(await walk("live", { what: "storefront", version: "c4" }), failed);
  const queue = { project: "shop", what: "queue", how: "shop-queue", use: ["storefront"] };
  await walk("resource", queue);
  for (const address of [storefront, "/projects/shop"]) {
    await see(visit(address), "Change stopped", "Not done: Put gift-cards live on storefront");
  }
});

it("leaves another component as it is while a version of this one moves", async () => {
  const { visit, walk, deliver } = atrium();
  deliver(await walk("live", { what: "storefront", version: "c4" }), { state: "building" });
  const root = visit("/projects/shop/components/orders");
  await see(root, "first-orders is live");
  expect(root.textContent).not.toContain("Changing");
});

it("does not say that it is retired before it stopped", async () => {
  const { visit, walk, deliver } = atrium();
  const id = await walk("retire", { what: "storefront" });
  deliver(id, { state: "building" });
  const moving = visit(storefront);
  await see(moving, "Changing", "Retire storefront");
  expect(moving.textContent).not.toContain("storefront is retired");
  press(moving, "Versions");
  await see(moving, "storefront is being retired");
  deliver(id, failed);
  const stopped = visit(storefront);
  await see(stopped, "Change stopped", "storefront went on running");
  expect(stopped.textContent).not.toContain("Nothing of it runs");
  expect(texts(stopped, "a").filter((text) => text === "Bring it back")).toHaveLength(1);
  press(stopped, "Versions");
  await see(stopped, "The change that retires storefront did not work");
  expect(stopped.textContent).not.toContain("Nothing of it runs");
});

it("does not say who can open it while that is not so", async () => {
  const { visit, walk, deliver } = atrium();
  const id = await walk("reach", { what: "shop.example.com", who: "nobody" });
  deliver(id, failed);
  const root = visit(storefront);
  await see(root, "The last change of shop.example.com did not work");
  expect(root.textContent).not.toContain("Only its own project can reach it");
  press(root, "Connections");
  await see(root, "Its last change did not work");
  expect(root.textContent).not.toContain("Nobody can open it");
  deliver(id, { state: "building" });
  await see(visit(storefront), "Who can open shop.example.com is changing");
});
