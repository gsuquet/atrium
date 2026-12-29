import { createSignal } from "solid-js";
import { expect, it } from "vitest";
import { find, open, press, texts } from "../testing.ts";
import { Switch } from "./Switch.tsx";

it("shows which view is chosen, and changes it", () => {
  const [view, setView] = createSignal<"Infrastructure" | "Add-ons" | "Types">("Add-ons");
  const root = open(() => (
    <Switch
      label="Views"
      choices={["Infrastructure", "Add-ons", "Types"]}
      chosen={view()}
      onChoose={setView}
    />
  ));
  expect(find(root, "fieldset").getAttribute("aria-label")).toBe("Views");
  expect(texts(root, "[aria-pressed=true]")).toEqual(["Add-ons"]);
  press(root, "Types");
  expect(texts(root, "[aria-pressed=true]")).toEqual(["Types"]);
});
