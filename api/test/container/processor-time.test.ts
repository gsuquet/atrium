import { describe, expect, it } from "vitest";
import { onTheUsualMachine } from "../processor-time.test-support.ts";

const usual = 4;
const times = { work: [9, 5, 6], reference: [3, 4, 5] };
const slowed = (times: number[], by: number) => times.map((time) => time * by);

describe("The processor time on the usual machine", () => {
  it("is the middle time, on a machine as fast as the usual one", () => {
    expect(onTheUsualMachine(times, usual)).toBe(6);
  });

  it("is the same on a slower machine", () => {
    const slower = { work: slowed(times.work, 2), reference: slowed(times.reference, 2) };
    expect(onTheUsualMachine(slower, usual)).toBe(6);
  });

  it("grows when the work itself gets slower", () => {
    expect(onTheUsualMachine({ ...times, work: slowed(times.work, 2) }, usual)).toBe(12);
  });

  it("does not pass without a measure", () => {
    expect(onTheUsualMachine({ work: [], reference: [] }, usual)).toBeNaN();
  });
});
