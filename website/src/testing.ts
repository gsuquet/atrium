import { render } from "@solidjs/web";
import type { Element } from "solid-js";
import { flush } from "solid-js";
import { afterEach } from "vitest";

const closers: (() => void)[] = [];

export function open(ui: () => Element): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  const dispose = render(ui, root);
  closers.push(() => {
    dispose();
    root.remove();
  });
  flush();
  return root;
}

export function find<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Nothing matches ${selector}`);
  }
  return element;
}

export function pressable(root: ParentNode, words: string): HTMLElement {
  const all = [...root.querySelectorAll<HTMLElement>("a, button")];
  const element = all.find(({ textContent }) => textContent.trim() === words);
  if (!element) {
    throw new Error(`Nothing to press says "${words}", only ${all.map((e) => e.textContent)}`);
  }
  return element;
}

export function press(root: ParentNode, words: string): void {
  pressable(root, words).click();
  flush();
}

export function key(name: string, held: KeyboardEventInit = {}): void {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { ...held, key: name, bubbles: true }),
  );
  flush();
}

export const texts = (root: ParentNode, selector: string) =>
  [...root.querySelectorAll(selector)].map(({ textContent }) => textContent);

afterEach(() => {
  for (const close of closers.splice(0)) {
    close();
  }
});
