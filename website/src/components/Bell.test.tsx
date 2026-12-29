import { expect, it } from "vitest";
import { find, open } from "../testing.ts";
import { Bell } from "./Bell.tsx";

it.each([
  { needYou: 3, somethingNew: true, says: "Notifications, 3 need you" },
  { needYou: 1, somethingNew: false, says: "Notifications, 1 needs you" },
  { needYou: 0, somethingNew: true, says: "Notifications, something new" },
  { needYou: 0, somethingNew: false, says: "Notifications, nothing new" },
])("says: $says", ({ needYou, somethingNew, says }) => {
  const root = open(() => (
    <Bell needYou={needYou} somethingNew={somethingNew} onPress={() => {}} />
  ));
  expect(find(root, "button").getAttribute("aria-label")).toBe(says);
  expect(find(root, "button").textContent).toBe(needYou ? String(needYou) : "");
});
