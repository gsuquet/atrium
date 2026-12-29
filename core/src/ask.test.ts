import { expect, it } from "vitest";
import { questionnaire } from "./ask.ts";

const colours = [
  { value: "red", text: "Red" },
  { value: "blue", text: "Blue" },
];
const colour = { key: "colour", label: "Colour", choices: colours };

it("keeps the answer that was given, and says it was given", () => {
  const { ask, questions } = questionnaire({ colour: "blue" });
  expect(ask.choice(colour)).toBe("blue");
  expect(questions).toEqual([{ ...colour, value: "blue", given: true }]);
});

it("takes the first choice, or the one proposed, when nothing was answered", () => {
  const { ask, questions } = questionnaire({});
  expect(ask.choice(colour)).toBe("red");
  expect(ask.choice({ ...colour, key: "second", initial: "blue" })).toBe("blue");
  expect(questions.map(({ given }) => given)).toEqual([false, false]);
});

it("refuses an answer that is not a choice, and goes on with a good one", () => {
  const { ask, questions } = questionnaire({ colour: "green" });
  expect(ask.choice(colour)).toBe("red");
  expect(questions[0]).toMatchObject({
    value: "green",
    fault: "“green” is not a choice here. Choose Red or Blue.",
  });
});

it("says why a choice is refused when it knows", () => {
  const { ask, questions } = questionnaire({ colour: "green" });
  ask.choice({ ...colour, refused: new Map([["green", "Green is sold out."]]) });
  expect(questions[0]?.fault).toBe("Green is sold out.");
});

it("refuses an answer of the wrong kind", () => {
  const { ask, questions } = questionnaire({ colour: ["red"], name: ["a"], many: "red" });
  ask.choice(colour);
  ask.text({ key: "name", label: "Name", check: () => undefined });
  ask.several({ ...colour, key: "many" });
  expect(questions.map(({ fault }) => fault)).toEqual([
    "Give one answer.",
    "Give one answer.",
    "Give a list of answers.",
  ]);
});

it("does not choose for you when the choice must be yours", () => {
  const { ask, questions } = questionnaire({});
  expect(ask.mustChoose({ ...colour, missing: "Choose a colour." })).toBeUndefined();
  expect(questions[0]).toMatchObject({ fault: "Choose a colour.", value: "" });
});

it("checks a text, without the spaces around it", () => {
  const { ask, questions } = questionnaire({ name: "  shop " });
  const check = (value: string) => (value === "shop" ? "Taken." : undefined);
  expect(ask.text({ key: "name", label: "Name", check })).toBe("shop");
  expect(questions[0]).toMatchObject({ fault: "Taken.", value: "shop" });
});

it("takes several answers, once each", () => {
  const { ask, questions } = questionnaire({ many: ["blue", "blue"], none: [], wrong: ["green"] });
  expect(ask.several({ ...colour, key: "many" })).toEqual(["blue"]);
  expect(ask.several({ ...colour, key: "none", missing: "Choose one." })).toEqual([]);
  expect(ask.several({ ...colour, key: "wrong" })).toEqual([]);
  expect(questions.map(({ fault }) => fault)).toEqual([
    undefined,
    "Choose one.",
    "“green” is not a choice here. Choose Red or Blue.",
  ]);
});

it("names the answers that nobody asked for", () => {
  const { ask, unasked } = questionnaire({ colour: "red", colr: "red" });
  ask.choice(colour);
  expect(unasked()).toEqual(["colr"]);
});
