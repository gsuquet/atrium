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
    setTimeout(() => this.dispatchEvent(new Event("close")));
  });
});

const closed = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 5);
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
  return { root, dialog: find<HTMLDialogElement>(root, "dialog"), onClose, setOpen };
}

it("covers the page, and says its name", () => {
  const { root, dialog } = shop();
  expect(dialog.showModal).toHaveBeenCalledOnce();
  expect(find(root, `#${dialog.getAttribute("aria-labelledby")}`).textContent).toBe("Add to shop");
  expect(dialog.textContent).toContain("Add a component");
});

it("closes with its button", async () => {
  const { root, dialog, onClose } = shop();
  press(root, "Close");
  await closed();
  expect(dialog.open).toBe(false);
  expect(onClose).toHaveBeenCalledOnce();
});

it("tells the page when Escape closed it", async () => {
  const { dialog, onClose } = shop();
  dialog.close();
  await closed();
  expect(onClose).toHaveBeenCalledOnce();
});

it("stays open when the page closes it and opens it again at once", async () => {
  const { dialog, onClose, setOpen } = shop();
  setOpen(false);
  flush();
  setOpen(true);
  flush();
  await closed();
  expect(dialog.open).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
});

it("can be opened again right after Escape", async () => {
  const { dialog, onClose, setOpen } = shop();
  if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) {
    dialog.close();
  }
  flush();
  expect(onClose).toHaveBeenCalledOnce();
  expect(dialog.open).toBe(false);
  setOpen(true);
  flush();
  await closed();
  expect(dialog.open).toBe(true);
  expect(onClose).toHaveBeenCalledOnce();
});
