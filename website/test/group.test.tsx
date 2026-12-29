import { filesOf } from "@atrium/core";
import { expect, it } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { atrium, see } from "./atrium.tsx";

const asMia = (more: Parameters<typeof atrium>[0] = {}) => atrium({ person: "mia", ...more });

const workshop = { owner: "group:makers", privacy: "private", runs: "cloudflare" };
const withLea = (project: object = {}) => ({
  ...documents,
  ...filesOf({
    "projects/workshop/project.yaml": { ...workshop, members: { lea: "look" }, ...project },
  }),
});

it("says that you own a project with your group", async () => {
  const root = asMia().visit("/projects");
  await see(root, "workshop", "You own it, through the group makers");
  expect(root.textContent).not.toContain("group:");
});

it("names the group to somebody else", async () => {
  await see(
    atrium({ documents: withLea() }).visit("/projects"),
    "The group makers owns it, and you may look",
  );
});

it("lists the group among the people of a project", async () => {
  const root = asMia({ documents: withLea() }).visit("/projects/workshop/settings");
  await see(root, "The group makers and lea", "The group makersOwns it");
});

it("counts the cost of a project of a group for the group", async () => {
  const root = asMia().visit("/projects/workshop/cost");
  await see(root, "It counts in the costs of the group makers.");
  expect(root.textContent).not.toContain("all your projects");
});

it("says who can bring back a retired project of a group", async () => {
  const retired = { since: "2026-12-01", until: "2099-12-31", by: "mia" };
  const root = atrium({ documents: withLea({ retired }) }).visit("/projects/workshop");
  await see(root, "Only the group makers can bring it back");
  const cost = asMia({ documents: withLea({ retired }) }).visit("/projects/workshop/cost");
  await see(cost, "It is retired in Git, so it does not count in the costs of the group makers.");
  const path = "projects/workshop/resources/workshop-db.yaml";
  const paid = filesOf({ [path]: { type: "database", runs: "google-cloud" } });
  const kept = asMia({ documents: { ...withLea({ retired }), ...paid } });
  await see(
    kept.visit("/projects/workshop/cost"),
    "€9, until its data is deleted",
    "only the storage it keeps still counts in the costs of the group makers.",
  );
});

it("says on Home for which group a project is", async () => {
  await see(asMia().visit("/"), "for the group makers");
});

it("says that the group can correct a file that nobody else can", async () => {
  const bad = filesOf({ "projects/workshop/components/bench.yaml": { type: "robot" } });
  const root = atrium({ documents: { ...withLea(), ...bad } }).visit("/projects/workshop");
  await see(root, "The group makers can correct it in Git.");
});

it("does not blame a file of the group for costs of your own", async () => {
  const robot = { type: "robot" };
  const own = { ...workshop, owner: "mia" };
  const root = asMia({
    documents: {
      ...documents,
      ...filesOf({
        "projects/own/project.yaml": own,
        "projects/own/components/mine.yaml": robot,
        "projects/workshop/components/bench.yaml": robot,
      }),
    },
  }).visit("/you");
  await see(root, "projects/own/components/mine.yaml");
  expect(root.textContent).not.toContain("bench.yaml");
});

it("starts a project for a group", async () => {
  const started = asMia();
  await started.walk("project", { name: "shed", owner: "group:makers" });
  await see(started.visit("/projects/shed/settings"), "The group makersOwns it");
});
