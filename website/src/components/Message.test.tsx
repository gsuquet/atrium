import { createSignal, flush } from "solid-js";
import { expect, it, vi } from "vitest";
import { find, open, press, pressable } from "../testing.ts";
import { Offline, Result, Skeleton, Warning } from "./Message.tsx";

it("tells a result to a screen reader too, and stays until you close it", () => {
  const [text, setText] = createSignal<string>();
  const onClose = vi.fn(() => setText(undefined));
  const root = open(() => (
    <Result text={text()} action={{ label: "See it", href: "/projects/shop" }} onClose={onClose} />
  ));
  const region = find(root, "[role=status]");
  expect(region.textContent).toBe("");
  setText("mailer 1.3.1 is live");
  flush();
  expect(region.textContent).toContain("mailer 1.3.1 is live");
  expect(pressable(root, "See it").getAttribute("href")).toBe("/projects/shop");
  press(root, "Close");
  expect(region.textContent).toBe("");
});

it("warns before something risky", () => {
  const root = open(() => <Warning>shop.example.com stops for everyone.</Warning>);
  expect(root.textContent).toBe("Be careful. shop.example.com stops for everyone.");
});

it("says how old the page is when nothing answers", () => {
  const root = open(() => <Offline since="09:12" />);
  expect(root.textContent).toContain("Atrium does not answer");
  expect(find(root, "p").textContent).toBe("This is how it was at 09:12.");
});

it("says that it loads", () => {
  const root = open(() => <Skeleton />);
  expect(find(root, "[role=status]").textContent).toBe("Loading");
});

it("gives the focus back to where it was", () => {
  const [text, setText] = createSignal<string | undefined>("mailer 1.3.1 is live");
  const root = open(() => (
    <>
      <button type="button">Before</button>
      <Result
        text={text()}
        action={{ label: "See it", href: "/" }}
        onClose={() => setText(undefined)}
      />
    </>
  ));
  pressable(root, "Before").focus();
  pressable(root, "See it").focus();
  pressable(root, "Close").focus();
  press(root, "Close");
  expect(document.activeElement).toBe(pressable(root, "Before"));
});

it("gives the focus back when what you can do closes it", () => {
  const [text, setText] = createSignal<string | undefined>("shop is retired");
  const root = open(() => (
    <>
      <button type="button">Before</button>
      <Result
        text={text()}
        action={{ label: "Undo", onPress: () => setText(undefined) }}
        onClose={() => {}}
      />
    </>
  ));
  pressable(root, "Before").focus();
  pressable(root, "Undo").focus();
  press(root, "Undo");
  expect(document.activeElement).toBe(pressable(root, "Before"));
});

it("still knows where the focus was when a second result came", () => {
  const [text, setText] = createSignal<string | undefined>("first done");
  const root = open(() => (
    <>
      <button type="button">Before</button>
      <Result
        text={text()}
        action={{ label: "See it", href: "/" }}
        onClose={() => setText(undefined)}
      />
    </>
  ));
  pressable(root, "Before").focus();
  pressable(root, "Close").focus();
  setText("second done");
  flush();
  press(root, "Close");
  expect(document.activeElement).toBe(pressable(root, "Before"));
});
