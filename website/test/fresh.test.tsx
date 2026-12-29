import { expect, it, vi } from "vitest";
import { atrium, find, see } from "./atrium.tsx";

it("leaves the page as it is when what it reads again is the same", async () => {
  const root = atrium().visit("/projects");
  await see(root, "shop", "blog");
  const link = find(root, "main a");
  link.focus();
  const asked = vi.mocked(fetch).mock.calls.length;
  dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBe(asked + 5));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(document.activeElement).toBe(link);
});

it("answers a press at once while it reads again slowly", async () => {
  const { visit, api } = atrium();
  const root = visit("/projects/shop");
  await see(root, "Components");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (asked: string) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return api.request(asked);
    }),
  );
  dispatchEvent(new Event("online"));
  const tab = [...root.querySelectorAll<HTMLElement>("[role=tab]")].find((one) =>
    one.textContent.startsWith("Cost"),
  );
  tab?.click();
  await vi.waitFor(() => expect(tab?.getAttribute("aria-selected")).toBe("true"), 500);
});
