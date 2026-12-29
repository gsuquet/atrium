import { expect, it } from "vitest";
import { addDays, dayInWords } from "./days.ts";

it.each([
  ["2026-12-29", 30, "2027-01-28"],
  ["2027-02-27", 2, "2027-03-01"],
  ["2028-02-28", 1, "2028-02-29"],
  ["2100-02-28", 1, "2100-03-01"],
  ["2000-02-28", 1, "2000-02-29"],
  ["2026-12-29", 0, "2026-12-29"],
  ["2026-12-29", 400, "2028-02-02"],
])("counts from %s, %i days, to %s", (day, days, end) => {
  expect(addDays(day, days)).toBe(end);
});

it("says a day in words", () => {
  expect(dayInWords("2027-01-28")).toBe("28 January 2027");
});
