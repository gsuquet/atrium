import { expect, it } from "vitest";
import { shop, worldFor } from "./example.test-support.ts";
import { limited } from "./example-paths.test-support.ts";
import { costsOf } from "./limits.ts";

it("compares a new cost with the limit of its owner", () => {
  const world = worldFor("lea");
  expect(costsOf(world, "lea", 25)).toEqual({
    check: {
      state: "ok",
      text: "All your projects: €0 a month now, €25 after. The limit is €25",
    },
  });
  expect(costsOf(world, "lea", 25.01)).toMatchObject({
    check: { state: "bad" },
    obstacle: { title: "This is above your limit" },
  });
});

it("gives who runs the platform no limit, and still tells the amount", () => {
  expect(costsOf(worldFor("sam"), "sam", 260)).toEqual({
    check: { state: "ok", text: "All your projects: €260 a month, was €0" },
  });
  expect(costsOf(worldFor("lea"), "sam", 260).check.text).toBe("sam has no limit");
});

it("lets somebody above a new, lower limit do what costs nothing more", () => {
  const world = worldFor("lea", {
    "people/lea.yaml": limited(5, 0),
    [`${shop}/components/orders.yaml`]: { type: "service", image: "a.example/b:1", runs: "paid" },
  });
  expect(costsOf(world, "lea", 0)).toEqual({
    check: { state: "ok", text: "It costs nothing more" },
  });
});
