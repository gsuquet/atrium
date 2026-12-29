import { expect, it } from "vitest";
import { type Ask, questionnaire, Unanswered } from "./ask.ts";
import type { Answers } from "./ports.ts";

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

const fault = (answers: Answers, asked: (ask: Ask) => unknown) => {
  const { ask, questions } = questionnaire(answers);
  expect(() => asked(ask)).toThrow(Unanswered);
  return questions[0];
};

it("stops at an answer that is not a choice, and names those that are", () => {
  expect(fault({ colour: "green" }, (ask) => ask.choice(colour))).toMatchObject({
    value: "green",
    fault: "“green” is not a choice here. Answer red or blue.",
  });
  expect(fault({}, (ask) => ask.choice({ ...colour, choices: [] }))?.fault).toBe("Choose one.");
  expect(fault({ colour: "red" }, (ask) => ask.choice({ ...colour, choices: [] }))?.fault).toBe(
    "There is nothing to choose here.",
  );
});

it("says why a choice is refused, before and after it is given", () => {
  const refused = [{ value: "green", text: "Green", why: "Green is sold out." }];
  const { ask, questions } = questionnaire({});
  ask.choice({ ...colour, refused });
  expect(questions[0]?.refused).toEqual(refused);
  expect(fault({ colour: "green" }, (one) => one.choice({ ...colour, refused }))?.fault).toBe(
    "Green is sold out.",
  );
});

it.each([[["red"]], [null], [3], [{}]])("refuses %j where it wants one text", (wrong) => {
  const answers = { colour: wrong, name: wrong } as unknown as Answers;
  expect(fault(answers, (ask) => ask.choice(colour))?.fault).toBe("Send one text, not a list.");
  const { ask, questions } = questionnaire(answers);
  ask.text({ key: "name", label: "Name", check: () => undefined });
  expect(questions[0]?.fault).toBe("Send one text, not a list.");
});

it("does not choose for you when the choice must be yours", () => {
  const missing = "Choose a colour.";
  expect(fault({}, (ask) => ask.mustChoose({ ...colour, missing }))).toMatchObject({
    fault: missing,
    value: "",
    given: false,
  });
  expect(questionnaire({ colour: "blue" }).ask.mustChoose({ ...colour, missing })).toBe("blue");
});

it("checks a text, without the spaces around it", () => {
  const { ask, questions } = questionnaire({ name: "  shop " });
  const check = (value: string) => (value === "shop" ? "Taken." : undefined);
  expect(ask.text({ key: "name", label: "Name", check })).toBe("shop");
  expect(questions[0]).toMatchObject({ fault: "Taken.", value: "shop" });
});

it("does not check a text that is too long", () => {
  const { ask, questions } = questionnaire({ name: "a".repeat(501) });
  ask.text({ key: "name", label: "Name", check: () => "checked" });
  expect(questions[0]?.fault).toBe("Use 500 characters or fewer.");
});

it("takes several answers, once each", () => {
  const { ask, questions } = questionnaire({
    many: ["blue", "blue"],
    none: [],
    wrong: ["red", "green"],
    text: "red",
  });
  const several = (key: string) => ask.several({ ...colour, key, missing: "Choose one." });
  expect(["many", "none", "wrong", "text"].map(several)).toEqual([["blue"], [], ["red"], []]);
  expect(questions.map((one) => one.fault)).toEqual([
    undefined,
    "Choose one.",
    "“green” is not a choice here. Answer red or blue.",
    'Send a list, for example ["red"].',
  ]);
});

it("names the answers that nobody asked for", () => {
  const { ask, unasked } = questionnaire({ colour: "red", colr: "red" });
  ask.choice(colour);
  expect(unasked()).toEqual(["colr"]);
});

it("says that several can be chosen, and which were given", () => {
  const { ask, questions } = questionnaire({ given: ["red", "blue"] });
  for (const key of ["given", "open"]) ask.several({ ...colour, key, missing: "Choose one." });
  expect(questions).toMatchObject([
    { several: true, given: true, value: ["red", "blue"] },
    { several: true, given: false, value: [] },
  ]);
});

it("names the first wrong one of several answers, and takes a text of the longest length", () => {
  const { ask, questions } = questionnaire({ many: ["green", "red"], name: "a".repeat(500) });
  ask.several({ ...colour, key: "many", missing: "Choose one." });
  ask.text({ key: "name", label: "Name", check: () => undefined });
  expect(questions.map(({ fault, given }) => [fault?.slice(0, 7), given])).toEqual([
    ["“green”", true],
    [undefined, true],
  ]);
});

it("does not hand on a text that is too long", () => {
  const { ask, questions } = questionnaire({ name: "x".repeat(100_000) });
  expect(ask.text({ key: "name", label: "Name", check: () => undefined })).toHaveLength(500);
  expect(questions[0]).toMatchObject({ fault: "Use 500 characters or fewer." });
  expect(questions[0]?.value).toHaveLength(500);
});
