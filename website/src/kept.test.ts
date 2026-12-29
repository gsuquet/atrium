import { createRoot, flush } from "solid-js";
import { afterEach, expect, it } from "vitest";
import { createKept } from "./kept.ts";

afterEach(() => localStorage.clear());

const keptOf = (person: string) => {
  const kept = createRoot(createKept);
  kept.belongsTo(person);
  flush();
  return kept;
};

it("keeps what a person muted and saw for that person only", () => {
  const sam = keptOf("sam");
  sam.setMuted(["smart-home"]);
  sam.setSeen(["1"]);
  sam.setLook("Dark");
  flush();
  expect(keptOf("sam").muted()).toEqual(["smart-home"]);
  const ana = keptOf("ana");
  expect([ana.muted(), ana.seen(), ana.look()]).toEqual([[], [], "Dark"]);
  expect(JSON.stringify({ ...localStorage })).not.toContain("smart-home");
});
