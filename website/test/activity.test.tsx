import { expect, it, vi } from "vitest";
import { atrium, find, isAt, press, pressable, see, texts } from "./atrium.tsx";

const goLive = { version: "c4" };

const noon = new Date(2026, 11, 29, 12).getTime();
const daysBefore = (days: number) => new Date(noon - days * 86_400_000).toISOString();

const sections = (root: HTMLElement) => texts(root, "main h2");
const rowsOf = (root: HTMLElement, section: string) => {
  const heading = [...root.querySelectorAll("main h2")].find(
    ({ textContent }) => textContent === section,
  );
  return texts(heading?.closest("section, details") ?? root, "li strong");
};

async function withRuns(started: ReturnType<typeof atrium>, days: readonly number[]) {
  const id = await started.walk("live", goLive);
  const run = await started.adapters.code.change(id);
  if (!run) throw new Error("No change");
  started.adapters.code.changes = async () =>
    days.map((before, index) => ({
      ...run,
      id: `${index}`,
      pressed: { ...run.pressed, at: daysBefore(before), summary: `Change ${index}` },
    }));
  return started;
}

const atNoon = () => vi.useFakeTimers({ now: noon, toFake: ["Date"] });

it("shows what waits, first what needs a look, and leads to its versions", async () => {
  const root = atrium().visit("/activity");
  await see(root, "Waiting, 3");
  expect(rowsOf(root, "Waiting, 3")).toEqual(["dark-menu", "gift-cards", "stock"]);
  find(root, "main li a").click();
  await isAt("/projects/shop/components/storefront/versions");
});

it("shows a change that goes on under Now, and leads to it", async () => {
  const started = atrium({ checks: "wait" });
  const id = await started.walk("live", goLive);
  const root = started.visit("/activity");
  await see(root, "Now", "Checking", "By you");
  expect(sections(root)).not.toContain("Today");
  find(root, `main a[href="/changes/${id}"]`).click();
  await isAt(`/changes/${id}`);
});

it("moves a change from Now to Today when it is done", async () => {
  const started = atrium({ checks: "wait" });
  const id = await started.walk("live", goLive);
  const root = started.visit("/activity");
  await see(root, "Now");
  started.finishChecks(id);
  await vi.waitFor(() => expect(sections(root)).toContain("Today"), 4000);
  expect(sections(root)).not.toContain("Now");
});

it("says which change stopped", async () => {
  const started = atrium({ checks: "wait" });
  const id = await started.walk("live", goLive);
  started.finishChecks(id, "test");
  const root = started.visit("/activity");
  await see(root, "Today");
  expect(find(root, `main a[href="/changes/${id}"]`).textContent).toContain("Stopped");
});

it("puts each change under its day, and keeps the old ones closed", async () => {
  const started = await withRuns(atrium(), [0, 1, 2, 7, 8, 30]);
  atNoon();
  try {
    const root = started.visit("/activity");
    await see(root, "Earlier, 2");
    expect(sections(root)).toEqual([
      "Waiting, 2",
      "Today",
      "Yesterday",
      "Last 7 days",
      "Earlier, 2",
    ]);
    expect(rowsOf(root, "Last 7 days")).toEqual(["Change 2", "Change 3"]);
    expect(find(root, "main").textContent).toContain("By you, at 12:00");
    const earlier = find<HTMLDetailsElement>(root, "main details");
    expect(earlier.open).toBe(false);
    find(earlier, "summary").click();
    expect(earlier.open).toBe(true);
    expect(root.textContent).not.toContain("last 100");
  } finally {
    vi.useRealTimers();
  }
});

it("says so when it shows only the last 100 changes", async () => {
  const started = await withRuns(
    atrium(),
    Array.from({ length: 100 }, () => 1),
  );
  await see(started.visit("/activity"), "These are the last 100 changes");
});

it("shows one project when asked, and keeps the choice in the address", async () => {
  const started = atrium({ person: "sam" });
  await started.walk("resource", { project: "blog", what: "queue", use: ["site"] });
  await started.walk("live", goLive);
  const root = started.visit("/activity?project=smart-home");
  await see(root, "Nothing happened in smart-home yet");
  const shop = pressable(root, "shop");
  shop.focus();
  press(root, "shop");
  await isAt("/activity?project=shop");
  await see(root, "dark-menu");
  expect(document.activeElement).toBe(shop);
  expect(pressable(root, "shop").getAttribute("aria-pressed")).toBe("true");
  press(root, "All");
  await isAt("/activity");
});

it("leads a new person to the paths", async () => {
  const root = atrium({ person: "ana" }).visit("/activity");
  await see(root, "Nothing happened yet");
  press(root, "Choose a path");
  await isAt("/paths");
});

it("does not say that nothing waits when the versions cannot be read", async () => {
  const started = atrium();
  started.adapters.code.versions = async () => {
    throw new Error("No answer");
  };
  const root = started.visit("/activity");
  await see(root, "Atrium cannot read every version now");
  expect(root.textContent).not.toContain("Nothing is waiting");
});
