import { filesOf } from "@atrium/core";
import { expect, it, vi } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { atrium, find, isAt, press, pressable, see, texts } from "./atrium.tsx";

const asSam = (more: Parameters<typeof atrium>[0] = {}) => atrium({ person: "sam", ...more });

const rowTo = (root: HTMLElement, href: string) => find(root, `main a[href="${href}"]`);

it("says how much runs in each place, and leads to it", async () => {
  const root = asSam().visit("/platform");
  await see(root, "Cloudflare");
  expect(rowTo(root, "/platform/places/cloudflare").textContent).toContain(
    "Runs 3 components and 1 resource",
  );
  rowTo(root, "/platform/places/home").click();
  await isAt("/platform/places/home");
  await see(root, "Back to Platform");
});

it("opens each tab at its own address, and reads the platform once", async () => {
  const root = asSam().visit("/platform");
  await see(root, "Cloudflare");
  press(root, "Types");
  await isAt("/platform/types");
  await see(root, "€0 on Cloudflare or at home, €3 on Google Cloud");
  press(root, "Rules");
  await isAt("/platform/rules");
  await see(root, "example.com", "30 days", "The cheapest place", "platform.yaml");
  press(root, "Infrastructure");
  await isAt("/platform");
  const asked = vi.mocked(fetch).mock.calls.filter(([address]) => address === "/api/v1/platform");
  expect(asked).toHaveLength(1);
});

it("opens a tab from its address", async () => {
  const root = asSam().visit("/platform/access");
  await see(root, "ana");
  expect(pressable(root, "Access").getAttribute("aria-selected")).toBe("true");
});

it("shows who may come in, with their limits", async () => {
  const root = asSam().visit("/platform/access");
  await see(root, "ana");
  expect(rowTo(root, "/platform/people/ana").textContent).toContain("2 projects, €10 a month");
  expect(rowTo(root, "/platform/people/sam").textContent).toContain("Runs the platform");
  rowTo(root, "/platform/people/lea").click();
  await isAt("/platform/people/lea");
});

it("names a file of a person that has a mistake", async () => {
  const root = asSam({
    documents: {
      ...documents,
      ...filesOf({ "people/ana.yaml": { limit: { projects: 2, cost: 10 } } }),
    },
  }).visit("/platform");
  await see(root, "Files with a mistake", "people/ana.yaml");
  expect(find(root, "[role=tab][aria-selected=true]").textContent).toContain("needs a look");
});

it("says why the platform is closed to who does not run it", async () => {
  await see(atrium().visit("/platform"), "You do not run the platform");
});

it("shows what a place offers and which projects run there", async () => {
  const root = asSam().visit("/platform/places/google-cloud");
  await see(root, "Google Cloud", "€3 a month", "€9 a month", "PreviewsNo", "BackupsYes");
  expect(texts(root, "main li strong")).toEqual(["shop"]);
  rowTo(root, "/projects/shop").click();
  await isAt("/projects/shop");
});

it("does not count what is retired in a place", async () => {
  const started = asSam();
  await started.walk("retire", { what: "project:blog" });
  const root = started.visit("/platform/places/cloudflare");
  await see(root, "Components2");
  expect(texts(root, "main li strong")).toEqual(["shop"]);
});

it("shows the limits of a person, their projects and where to change them", async () => {
  const root = asSam().visit("/platform/people/lea");
  await see(root, "Uses the platform", "€25 a month", "people/lea.yaml");
  expect(texts(root, "main li strong")).toEqual(["shop"]);
});

it("says so when a person has no limit or no project", async () => {
  await see(asSam().visit("/platform/people/sam"), "Runs the platform", "No limit");
  await see(asSam().visit("/platform/people/ana"), "No project that you may look at");
});

it("says so when a place or a person does not exist", async () => {
  await see(asSam().visit("/platform/places/moon"), "This place does not exist");
  await see(asSam().visit("/platform/people/kim"), "This person does not exist");
});

it("shows the mistakes of projects first, apart from who may come in", async () => {
  const root = asSam({
    documents: {
      ...documents,
      ...filesOf({
        "projects/lost/project.yaml": { owner: "ana", privacy: "open", runs: "home" },
        "projects/shop/components/orders.yaml": { type: "robot" },
      }),
    },
  }).visit("/platform");
  await see(root, "Files with a mistake", "projects/lost/project.yaml", "Of the project lost");
  expect(find(root, "[role=tab][aria-selected=true]").textContent).toContain("needs a look");
  expect(pressable(root, "Open shop").getAttribute("href")).toBe("/projects/shop");
  expect(() => pressable(root, "Open lost")).toThrow();
  find(root, "[role=tab]:last-child").click();
  await see(root, "Who may come in");
  expect(root.textContent).not.toContain("Files with a mistake");
});
