import { createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { open, press, pressable } from "../testing.ts";
import { Button, TextButton } from "./Button.tsx";

it("does something when pressed", () => {
  const onPress = vi.fn();
  const root = open(() => <Button onPress={onPress}>Check it</Button>);
  press(root, "Check it");
  expect(onPress).toHaveBeenCalledOnce();
});

it("is a link when it opens a page, so that it opens in a new tab too", () => {
  const root = open(() => <TextButton href="/paths">All 15 paths</TextButton>);
  expect(pressable(root, "All 15 paths").getAttribute("href")).toBe("/paths");
});

it("does nothing while it is off", () => {
  const onPress = vi.fn();
  const root = open(() => (
    <Button off onPress={onPress}>
      Check it
    </Button>
  ));
  press(root, "Check it");
  expect(onPress).not.toHaveBeenCalled();
});

it("keeps the focus when it turns off", () => {
  const [off, setOff] = createSignal(false);
  const root = open(() => (
    <Button off={off()} onPress={() => setOff(true)}>
      Check it
    </Button>
  ));
  pressable(root, "Check it").focus();
  press(root, "Check it");
  expect(pressable(root, "Check it").getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(pressable(root, "Check it"));
});
