import { createSignal, flush } from "solid-js";
import { beforeEach, expect, it, vi } from "vitest";
import { find, open, press } from "../testing.ts";
import { Sheet } from "./Sheet.tsx";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
});

function shop() {
  const [isOpen, setOpen] = createSignal(false);
  const onClose = vi.fn(() => setOpen(false));
  const root = open(() => (
    <Sheet title="Add to shop" open={isOpen()} onClose={onClose}>
      Add a component
    </Sheet>
  ));
  setOpen(true);
  flush();
  return { root, dialog: find<HTMLDialogElement>(root, "dialog"), onClose };
}

it("covers the page, and says its name", () => {
  const { root, dialog } = shop();
  expect(dialog.showModal).toHaveBeenCalledOnce();
  expect(find(root, `#${dialog.getAttribute("aria-labelledby")}`).textContent).toBe("Add to shop");
  expect(dialog.textContent).toContain("Add a component");
});

it("closes with its button", () => {
  const { root, dialog, onClose } = shop();
  press(root, "Close");
  expect(dialog.open).toBe(false);
  expect(onClose).toHaveBeenCalledOnce();
});

it("tells the page when Escape closed it", () => {
  const { dialog, onClose } = shop();
  dialog.close();
  flush();
  expect(onClose).toHaveBeenCalledOnce();
});
