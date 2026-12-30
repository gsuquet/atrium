import { filesOf } from "@atrium/core";
import { expect, it } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { atrium, find, hrefOf, noPress, see, texts } from "./atrium.tsx";

const database = "/projects/shop/resources/shop-db";

it("says what it is, its size, its backup, its cost and who uses it", async () => {
  const root = atrium().visit(database);
  await see(root, "Database in shop", "0.5 GB", "SQLite", "Every night", "€0 a month");
  expect(find(root, "h1").textContent).toBe("shop-db");
  expect(find(root, "main").textContent).not.toContain("Cloudflare");
  expect(hrefOf(root, "Back to shop")).toBe("/projects/shop");
  expect(hrefOf(root, "ordersService")).toBe("/projects/shop/components/orders");
  expect(hrefOf(root, "storefrontWeb app")).toBe("/projects/shop/components/storefront");
  expect(root.textContent).toContain("projects/shop/resources/shop-db.yaml");
});

it("connects another component of the project", async () => {
  const root = atrium().visit(database);
  await see(root, "Used by");
  expect(hrefOf(root, "Connect a component")).toBe(
    "/paths/resource?project=shop&what=database&how=shop-db",
  );
});

it("offers no connection when every component uses it", async () => {
  const root = atrium({ person: "sam" }).visit("/projects/smart-home/resources/home-files");
  await see(root, "File storage in smart-home", "10 GB", "No backup yet");
  noPress(root, "Connect a component");
});

it("does not promise a backup of what waits in a queue, nor a size it does not know", async () => {
  const root = atrium().visit("/projects/shop/resources/shop-queue");
  await see(root, "Queue in shop", "None. What waits in it can be lost");
  expect(root.textContent).not.toContain("GB");
});

it("does not promise a backup of an event stream either", async () => {
  const events = filesOf({
    "projects/shop/resources/shop-events.yaml": { type: "event-stream", runs: "cloudflare" },
  });
  const root = atrium({ documents: { ...documents, ...events } }).visit(
    "/projects/shop/resources/shop-events",
  );
  await see(root, "Event stream in shop", "None. Its events can be lost");
});

it("shows its changes, and those of who was connected to it", async () => {
  const { visit, walk } = atrium();
  await walk("resource", { project: "shop", what: "database", how: "shop-db", use: ["mailer"] });
  const root = visit(database);
  await see(root, "Connect mailer to shop-db", "By you");
  expect(hrefOf(root, "mailerBackground job")).toBe("/projects/shop/components/mailer");
});

it("says until when it is kept once it is retired, and brings it back", async () => {
  const { visit, walk } = atrium();
  await walk("retire", { what: "shop-db" });
  const root = visit(database);
  await see(root, "shop-db is retired", "You can bring it back until");
  expect(hrefOf(root, "Bring it back")).toBe("/paths/bring?what=shop-db");
  noPress(root, "Connect a component");
  expect(texts(root, "a")).not.toContain("Retire shop-db");
});

it("does not promise what is not kept any more", async () => {
  const path = "projects/shop/resources/shop-db.yaml";
  const retired = { since: "2020-01-01", until: "2020-01-31", by: "lea" };
  const root = atrium({
    documents: {
      ...documents,
      ...filesOf({
        [path]: { type: "database", runs: "cloudflare", retired },
      }),
    },
  }).visit(database);
  await see(root, "It was kept until 31 January 2020");
  noPress(root, "Bring it back");
});

it("lets who may only look, look", async () => {
  const members = { ana: "look" };
  const path = "projects/shop/project.yaml";
  const root = atrium({
    person: "ana",
    documents: {
      ...documents,
      ...filesOf({
        [path]: { owner: "lea", members, privacy: "public", runs: "cloudflare" },
      }),
    },
  }).visit(database);
  await see(root, "€0 a month");
  noPress(root, "Retire");
  noPress(root, "Connect a component");
});

it("shows the mistake in its file, or that nothing is here", async () => {
  const path = "projects/shop/resources/shop-db.yaml";
  const { visit } = atrium({
    documents: { ...documents, ...filesOf({ [path]: { type: "base" } }) },
  });
  await see(visit(database), "Its file has a mistake", path);
  await see(atrium({ person: "ana" }).visit(database), "Nothing here");
});

it("lets a member who may change the project retire it", async () => {
  const root = atrium({ person: "sam" }).visit(database);
  await see(root, "€0 a month");
  expect(hrefOf(root, "Retire shop-db")).toBe("/paths/retire?what=shop-db");
});

it("does not say that nothing uses it when a file could not be read, nor names who is retired", async () => {
  const queue = "/projects/shop/resources/shop-queue";
  const broken = filesOf({ "projects/shop/components/mailer.yaml": { type: "webapp" } });
  await see(
    atrium({ documents: { ...documents, ...broken } }).visit(queue),
    "No component that could be read uses it.",
  );
  const { visit, walk } = atrium();
  await walk("retire", { what: "mailer" });
  await see(visit(queue), "No component uses it.");
});
