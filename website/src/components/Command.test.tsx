import { afterEach, expect, it, vi } from "vitest";
import { find, open, pressable } from "../testing.ts";
import { Command } from "./Command.tsx";

const clipboard = (writeText: (text: string) => Promise<void>) =>
  vi.stubGlobal("navigator", { clipboard: { writeText } });

afterEach(() => vi.unstubAllGlobals());

it("copies the command, and says so", async () => {
  const writeText = vi.fn(async () => {});
  clipboard(writeText);
  const root = open(() => <Command>mise run cluster:up kind-loc-02</Command>);
  pressable(root, "Copy the command").click();
  await vi.waitFor(() => expect(find(root, "[role=status]").textContent).toBe("Copied"));
  expect(writeText).toHaveBeenCalledWith("mise run cluster:up kind-loc-02");
});

it("says so when the browser refuses", async () => {
  clipboard(async () => {
    throw new Error("no");
  });
  const root = open(() => <Command>atrium status</Command>);
  pressable(root, "Copy the command").click();
  await vi.waitFor(() => expect(find(root, "[role=status]").textContent).toBe("Not copied"));
});
