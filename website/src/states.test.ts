import { expect, it } from "vitest";
import { iconOfType } from "./states.ts";

it.each(["robot", "constructor"])("shows a plain icon for a type it does not know: %s", (type) => {
  expect(iconOfType(type)).toBe("package");
});
