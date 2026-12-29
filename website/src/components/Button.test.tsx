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
