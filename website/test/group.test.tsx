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
  await see(root, "workshop", "You own it with the group makers");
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
});

it("starts a project for a group", async () => {
  const started = asMia();
  await started.walk("project", { name: "shed", owner: "group:makers" });
  await see(started.visit("/projects/shed/settings"), "The group makersOwns it");
});
