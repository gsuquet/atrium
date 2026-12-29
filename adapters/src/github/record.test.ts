import type { Pressed } from "@atrium/core";
import { expect, it } from "vitest";
import { pressedIn, recordOf } from "./record.ts";

const pressed: Pressed = {
  path: "project",
  answers: { name: "garden" },
  by: "lea",
  at: "2026-12-29T12:00:00.000Z",
  project: "garden",
  things: ["project:garden"],
  summary: "Start a project called garden",
  steps: ["Its space is prepared", "garden is ready"],
  done: { title: "garden is ready", rows: [] },
  stays: "Nothing else changed",
  undo: { never: "It is new" },
};

it("reads back what it wrote", () => {
  expect(pressedIn(`A title\n\n${recordOf(pressed)}`)).toEqual(pressed);
});

it.each(["", "soon", "2026-13-45T12:00:00Z", "2026-12-29", "12"])(
  "reads no record of the time “%s”",
  (at) => {
    expect(pressedIn(recordOf({ ...pressed, at }))).toBeUndefined();
  },
);

it("reads no record that is far too long", () => {
  expect(pressedIn(recordOf({ ...pressed, stays: "x".repeat(300_000) }))).toBeUndefined();
});
