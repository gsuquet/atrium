import { createSignal, flush } from "solid-js";
import { expect, it } from "vitest";
import { find, open, press, texts } from "../testing.ts";
import { OneAnswer, SecretQuestion, SeveralAnswers, TextQuestion } from "./Question.tsx";

const described = (root: ParentNode, selector: string) =>
  root.querySelector(`#${find(root, selector).getAttribute("aria-describedby")}`)?.textContent;

const answer = (root: ParentNode, value: string) => {
  find(root, `input[value="${value}"]`).click();
  flush();
};

it("ties the hint and the mistake to the field", () => {
  const root = open(() => (
    <TextQuestion
      label="Name"
      value="My Photos!!"
      onAnswer={() => {}}
      hint="Small letters."
      mistake="Try my-photos."
    />
  ));
  expect(find<HTMLInputElement>(root, "input").labels?.[0]?.textContent).toBe("Name");
  expect(described(root, "input")).toBe("Try my-photos.Small letters.");
  expect(find(root, "input").getAttribute("aria-invalid")).toBe("true");
});

it("gives what was typed", () => {
  const [name, setName] = createSignal("");
  const root = open(() => <TextQuestion label="Name" value={name()} onAnswer={setName} />);
  const input = find<HTMLInputElement>(root, "input");
  input.value = "garden";
  input.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flush();
  expect(name()).toBe("garden");
  expect(input.hasAttribute("aria-invalid")).toBe(false);
  expect(input.required).toBe(true);
});

it("hides a secret until you ask to see it", () => {
  const root = open(() => (
    <SecretQuestion label="Value on Live" value="example" onAnswer={() => {}} />
  ));
  expect(find<HTMLInputElement>(root, "input").type).toBe("password");
  press(root, "Show Value on Live");
  expect(find<HTMLInputElement>(root, "input").type).toBe("text");
  press(root, "Hide Value on Live");
  expect(find<HTMLInputElement>(root, "input").type).toBe("password");
});

it("takes one answer", () => {
  const [who, setWho] = createSignal("Only me");
  const root = open(() => (
    <OneAnswer
      label="Who can open it"
      options={["Only me", "Everyone"]}
      value={who()}
      onAnswer={setWho}
      hint="They sign in."
    />
  ));
  expect(find(root, "legend").textContent).toBe("Who can open it");
  expect(described(root, "fieldset")).toBe("They sign in.");
  answer(root, "Everyone");
  expect(who()).toBe("Everyone");
});

it("does not ask when there is only one answer", () => {
  const root = open(() => (
    <OneAnswer label="Runs on" options={["Cloudflare"]} value="Cloudflare" onAnswer={() => {}} />
  ));
  expect(root.querySelector("input")).toBeNull();
  expect(root.textContent).toBe("Runs onCloudflare");
});

it("takes several answers, and keeps them in the order of the question", () => {
  const [used, setUsed] = createSignal<string[]>(["cleanup"]);
  const root = open(() => (
    <SeveralAnswers
      label="Which components use it"
      options={["orders", "mailer", "cleanup"]}
      values={used()}
      onAnswer={setUsed}
    />
  ));
  answer(root, "orders");
  expect(used()).toEqual(["orders", "cleanup"]);
  answer(root, "cleanup");
  expect(used()).toEqual(["orders"]);
  expect(texts(root, "label")).toEqual(["orders", "mailer", "cleanup"]);
});

it("shows the answer it has, in one group", () => {
  const root = open(() => (
    <OneAnswer
      label="Who can open it"
      options={["Only me", "Everyone"]}
      value="Everyone"
      onAnswer={() => {}}
      mistake="Not on this platform."
    />
  ));
  const inputs = [...root.querySelectorAll("input")];
  expect(inputs.map(({ checked }) => checked)).toEqual([false, true]);
  expect(inputs[0]?.name).toBeTruthy();
  expect(inputs[0]?.name).toBe(inputs[1]?.name);
  expect(inputs.map((input) => input.getAttribute("aria-invalid"))).toEqual(["true", "true"]);
});

it("says what is wrong with the only answer too", () => {
  const root = open(() => (
    <OneAnswer
      label="Runs on"
      options={["Cloudflare"]}
      value=""
      onAnswer={() => {}}
      mistake="Not allowed."
    />
  ));
  expect(root.textContent).toBe("Runs onCloudflareNot allowed.");
});
