import { filesOf } from "@atrium/core";
import { expect, it } from "vitest";
import { documents } from "../../adapters/src/pretend/example.ts";
import { atrium, find, isAt, press, pressable, see, texts } from "./atrium.tsx";

const openAll = (root: HTMLElement) => {
  for (const summary of root.querySelectorAll<HTMLElement>("summary")) summary.click();
};

it("says who is in the project, who can open it, where it runs and where that is changed", async () => {
  const root = atrium().visit("/projects/shop/settings");
  await see(root, "Settings of shop", "You and sam", "Public, on Cloudflare, about €12 a month");
  openAll(root);
  expect(texts(root, "dt")).toEqual(expect.arrayContaining(["lea, you", "sam"]));
  for (const words of ["Owns it", "May change it", "projects/shop/project.yaml", "in Git"]) {
    expect(root.textContent).toContain(words);
  }
  press(root, "Back to shop");
  await isAt("/projects/shop");
});

it("says how versions move, only for what has previews", async () => {
  const root = atrium().visit("/projects/shop/settings");
  await see(root, "How versions move", "orders and storefront", "Changed in Gitmailer");
  const home = atrium({ person: "sam" }).visit("/projects/smart-home/settings");
  await see(home, "Only at home, at home, €0 a month");
  expect(home.textContent).not.toContain("How versions move");
});

it("leads the owner to retiring it", async () => {
  const root = atrium().visit("/projects/shop/settings");
  await see(root, "Settings of shop");
  openAll(root);
  find(root, "a.danger").click();
  await isAt("/paths/retire?what=project%3Ashop");
});

it("does not offer to retire what is not mine", async () => {
  const root = atrium({ person: "sam" }).visit("/projects/shop/settings");
  await see(root, "lea and you");
  expect(root.textContent).not.toContain("Retire");
});

it("offers the way back when it is retired", async () => {
  const started = atrium();
  await started.walk("retire", { what: "project:shop" });
  const root = started.visit("/projects/shop/settings");
  await see(root, "shop is retired");
  expect(() => pressable(root, "Retire this project")).toThrow();
  press(root, "Bring it back");
  await isAt("/paths/bring?what=project%3Ashop");
});

it("names the file when its mistake hides the project", async () => {
  const root = atrium({
    documents: {
      ...documents,
      ...filesOf({
        "projects/shop/project.yaml": { owner: "lea", members: {}, privacy: "open", runs: "home" },
      }),
    },
  }).visit("/projects/shop/settings");
  await see(root, "projects/shop/project.yaml", "Correct it in Git");
});

it("says so when there is no such project", async () => {
  await see(atrium().visit("/projects/nowhere/settings"), "Nothing here");
});
