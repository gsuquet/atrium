import { createSignal } from "solid-js";
import { expect, it } from "vitest";
import { find, key, open, press, texts } from "../testing.ts";
import { Tabs } from "./Tabs.tsx";

function project() {
  const [tab, setTab] = createSignal("Overview");
  return open(() => (
    <Tabs
      label="shop"
      tabs={[{ name: "Overview" }, { name: "Health", needsALook: true }, { name: "Settings" }]}
      chosen={tab()}
      onChoose={setTab}
    >
      <p>The page {tab()}</p>
    </Tabs>
  ));
}

const chosen = (root: ParentNode) => texts(root, "[aria-selected=true]");

it("shows the page of the chosen tab", () => {
  const root = project();
  press(root, "Settings");
  expect(chosen(root)).toEqual(["Settings"]);
  const panel = find(root, "[role=tabpanel]");
  expect(panel.textContent).toBe("The page Settings");
  expect(panel.getAttribute("aria-labelledby")).toBe(find(root, "[aria-selected=true]").id);
  expect(find(root, "[aria-selected=true]").getAttribute("aria-controls")).toBe(panel.id);
});

it("moves with the arrow keys, and goes round", () => {
  const root = project();
  find(root, "[role=tab]").focus();
  key("ArrowRight");
  expect(chosen(root)).toEqual(["Health, needs a look"]);
  expect(document.activeElement?.textContent).toBe("Health, needs a look");
  key("End");
  expect(chosen(root)).toEqual(["Settings"]);
  key("ArrowRight");
  expect(chosen(root)).toEqual(["Overview"]);
  key("ArrowLeft");
  expect(chosen(root)).toEqual(["Settings"]);
  key("Home");
  expect(chosen(root)).toEqual(["Overview"]);
});

it("takes one stop of the Tab key", () => {
  const root = project();
  expect(texts(root, "[role=tab][tabindex='0']")).toEqual(["Overview"]);
  expect(texts(root, "[role=tab][tabindex='-1']")).toEqual(["Health, needs a look", "Settings"]);
});
