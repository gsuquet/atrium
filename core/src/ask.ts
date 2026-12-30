import type { Answers } from "./ports.ts";

export interface Choice<T extends string = string> {
  value: T;
  text: string;
  hint?: string;
  why?: string;
  cost?: string;
  link?: string;
}

export interface Refused {
  value: string;
  text: string;
  why: string;
}

export interface Question {
  key: string;
  label: string;
  hint?: string;
  choices?: readonly Choice[];
  refused?: readonly Refused[];
  several?: true;
  value: string | readonly string[];
  given: boolean;
  fault?: string;
}

interface Asked {
  key: string;
  label: string;
  hint?: string;
}

interface AskedText extends Asked {
  initial?: string;
  check(value: string): string | undefined;
}

interface AskedChoice<T extends string> extends Asked {
  choices: readonly Choice<T>[];
  refused?: readonly Refused[];
}

export interface Ask {
  text(asked: AskedText): string;
  choice<T extends string>(asked: AskedChoice<T> & { initial?: T }): T;
  mustChoose<T extends string>(asked: AskedChoice<T> & { missing: string }): T;
  several<T extends string>(asked: AskedChoice<T> & { missing: string }): T[];
}

export class Unanswered extends Error {}

const longest = 500;

const notAChoice = (value: string, choices: readonly Choice[]) =>
  choices.length === 0
    ? "There is nothing to choose here."
    : `“${value.slice(0, 60)}” is not a choice here. Answer ${choices.map((one) => one.value).join(" or ")}.`;

const isList = (answer: unknown): answer is readonly string[] =>
  Array.isArray(answer) && answer.every((item) => typeof item === "string");

export function questionnaire(given: Answers) {
  const answers: Answers = typeof given === "object" && given !== null ? given : {};
  const questions: Question[] = [];
  const answered = (key: string): unknown =>
    Object.hasOwn(answers, key) ? answers[key] : undefined;

  function choose<T extends string>(
    { initial, ...asked }: AskedChoice<T> & { initial?: T },
    missing: string,
  ): T {
    const answer = answered(asked.key);
    const found = asked.choices.find(({ value }) => value === answer)?.value;
    const chosen = answer === undefined ? initial : found;
    let fault = missing;
    if (typeof answer === "string") {
      const refused = asked.refused?.find(({ value }) => value === answer);
      fault = refused?.why ?? notAChoice(answer, asked.choices);
    } else if (answer !== undefined) fault = "Send one text, not a list.";
    questions.push({
      ...asked,
      value: chosen ?? (typeof answer === "string" ? answer : ""),
      given: answer !== undefined,
      ...(chosen === undefined ? { fault } : {}),
    });
    if (chosen === undefined) throw new Unanswered();
    return chosen;
  }

  const ask: Ask = {
    text({ initial = "", check, ...asked }) {
      const answer = answered(asked.key);
      const whole = (typeof answer === "string" ? answer : initial).trim();
      const value = whole.slice(0, longest);
      let fault: string | undefined;
      if (answer !== undefined && typeof answer !== "string") fault = "Send one text, not a list.";
      else if (whole.length > longest) fault = `Use ${longest} characters or fewer.`;
      else fault = check(value);
      questions.push({
        ...asked,
        value,
        given: answer !== undefined,
        ...(fault === undefined ? {} : { fault }),
      });
      return value;
    },
    choice(asked) {
      return choose({ ...asked, initial: asked.initial ?? asked.choices[0]?.value }, "Choose one.");
    },
    mustChoose({ missing, ...asked }) {
      return choose(asked, missing);
    },
    several({ missing, ...asked }) {
      const answer = answered(asked.key);
      const items = isList(answer) ? [...new Set(answer)] : [];
      const found = asked.choices.filter(({ value }) => items.includes(value));
      const wrong = items.find((value) => !found.some((good) => good.value === value));
      let fault = found.length === 0 ? missing : undefined;
      if (wrong !== undefined) fault = notAChoice(wrong, asked.choices);
      if (answer !== undefined && !isList(answer)) {
        fault = `Send a list, for example ["${asked.choices[0]?.value ?? "name"}"].`;
      }
      questions.push({
        ...asked,
        several: true,
        value: items,
        given: answer !== undefined,
        ...(fault === undefined ? {} : { fault }),
      });
      return found.map(({ value }) => value);
    },
  };

  return {
    ask,
    questions,
    unasked: () => Object.keys(answers).filter((key) => !questions.some((one) => one.key === key)),
  };
}
