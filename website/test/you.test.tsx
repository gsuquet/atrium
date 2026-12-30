import { filesOf } from "@atrium/core";
import { expect, it, vi } from "vitest";
import { atrium, find, press, pressable, see, texts } from "./atrium.tsx";

const goLive = { version: "c4" };

it("says who you are and what you can use", async () => {
  const root = atrium().visit("/you");
  await see(root, "lea, uses the platform", "1 of 5 projects", "€12 of €25 a month");
});

it("tells your groups, and that what they own does not count for you", async () => {
  await see(atrium({ person: "mia" }).visit("/you"), "0 of 5", "makers", "counts for the group");
  const alone = atrium().visit("/you");
  await see(alone, "1 of 5 projects");
  expect(alone.textContent).not.toContain("Your groups");
});

it("says so when a person has no limit", async () => {
  const root = atrium({ person: "sam" }).visit("/you");
  await see(root, "sam, runs the platform", "No limit");
  expect(root.textContent).not.toContain("undefined");
});

it("changes the look, and keeps it for the next visit", async () => {
  const { visit } = atrium();
  const root = visit("/you");
  await see(root, "Look");
  expect(pressable(root, "As the device").getAttribute("aria-pressed")).toBe("true");
  press(root, "Dark");
  await vi.waitFor(() => expect(document.documentElement.style.colorScheme).toBe("dark"));
  const next = visit("/you");
  await see(next, "Look");
  expect(pressable(next, "Dark").getAttribute("aria-pressed")).toBe("true");
  press(next, "As the device");
  await vi.waitFor(() => expect(document.documentElement.style.colorScheme).toBe(""));
});

it("mutes a project, and brings its results back", async () => {
  const started = atrium();
  await started.walk("live", goLive);
  const root = started.visit("/you");
  await see(root, "From every project");
  const muted = () => find<HTMLInputElement>(root, "input[value=shop]");
  muted().click();
  await see(root, "Without shop");
  expect(localStorage.getItem("atrium-muted")).toBe('["shop"]');
  muted().click();
  await see(root, "From every project");
});

it("keeps a muted project that is no longer there, so that it can come back", async () => {
  localStorage.setItem("atrium-muted", '["gone"]');
  localStorage.setItem("atrium-person", '"lea"');
  const root = atrium().visit("/you");
  await see(root, "Without gone");
  find(root, "input[value=gone]").click();
  await see(root, "From every project");
});

it("has nothing to mute for a new person", async () => {
  const root = atrium({ person: "ana" }).visit("/you");
  await see(root, "0 of 2 projects", "You have no project yet");
});

it("names the file that stops the count of the costs", async () => {
  const { documents } = await import("../../adapters/src/pretend/example.ts");
  const root = atrium({
    documents: {
      ...documents,
      ...filesOf({
        "projects/shop/components/orders.yaml": { type: "service", runs: "nowhere" },
      }),
    },
  }).visit("/you");
  await see(root, "cannot be counted", "projects/shop/components/orders.yaml");
  expect(texts(root, "main a[href='/projects/shop']")).toHaveLength(1);
});

it("tells the other ways to use Atrium, and which tools it talks to", async () => {
  const started = atrium();
  started.adapters.cost = { tool: "opencost", works: async () => false };
  const root = started.visit("/you");
  await see(root, "/api/v1", "atrium status", "opencost", "Failed", "Works");
});

it("still shows the rest when the tools cannot be read", async () => {
  const started = atrium();
  const root = started.visit("/you");
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", (asked: string, init?: RequestInit) =>
    asked.endsWith("/status")
      ? Promise.resolve(new Response(null, { status: 503 }))
      : answer(asked, init),
  );
  await see(root, "lea, uses the platform", "Atrium could not ask its tools");
});
