import type { Answers } from "./ports.ts";

export interface Choice<T extends string = string> {
  value: T;
  text: string;
  hint?: string;
}

export interface Question {
  key: string;
  label: string;
  hint?: string;
  choices?: readonly Choice[];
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
  refused?: ReadonlyMap<string, string>;
}

export interface Ask {
  text(asked: AskedText): string;
  choice<T extends string>(asked: AskedChoice<T> & { initial?: T }): T;
  mustChoose<T extends string>(asked: AskedChoice<T> & { missing: string }): T | undefined;
  several<T extends string>(asked: AskedChoice<T> & { missing?: string }): T[];
}

const notAChoice = (value: string, choices: readonly Choice[]) =>
  `“${value}” is not a choice here. Choose ${choices.map(({ text }) => text).join(" or ")}.`;

export function questionnaire(answers: Answers) {
  const questions: Question[] = [];
  const answered = (key: string) => (Object.hasOwn(answers, key) ? answers[key] : undefined);
  const add = (asked: Omit<Question, "fault">, fault: string | undefined) => {
    questions.push(fault === undefined ? asked : { ...asked, fault });
  };

  const one = <T extends string>(
    asked: AskedChoice<T>,
    initial: T | undefined,
    missing: string,
  ) => {
    const { key, label, hint, choices, refused } = asked;
    const answer = answered(key);
    const found = choices.find(({ value }) => value === answer)?.value;
    let fault: string | undefined;
    if (answer === undefined) fault = initial === undefined ? missing : undefined;
    else if (typeof answer !== "string") fault = "Give one answer.";
    else if (found === undefined) fault = refused?.get(answer) ?? notAChoice(answer, choices);
    add(
      {
        key,
        label,
        ...(hint === undefined ? {} : { hint }),
        choices,
        value: answer ?? initial ?? "",
        given: answer !== undefined,
      },
      fault,
    );
    return found;
  };

  const ask: Ask = {
    text({ key, label, hint, initial = "", check }) {
      const answer = answered(key);
      const value = (typeof answer === "string" ? answer : initial).trim();
      const wrongKind = answer !== undefined && typeof answer !== "string";
      add(
        { key, label, ...(hint === undefined ? {} : { hint }), value, given: answer !== undefined },
        wrongKind ? "Give one answer." : check(value),
      );
      return value;
    },
    choice({ initial, ...asked }) {
      const start = initial ?? asked.choices[0]?.value;
      if (start === undefined) throw new Error(`${asked.key} has no choice`);
      return one(asked, start, "") ?? start;
    },
    mustChoose: ({ missing, ...asked }) => one(asked, undefined, missing),
    several({ key, label, hint, choices, missing }) {
      const answer = answered(key);
      const given = Array.isArray(answer) ? [...new Set<string>(answer)] : [];
      const found = choices.filter(({ value }) => given.includes(value)).map(({ value }) => value);
      const wrong = given.find((value) => !found.some((good) => good === value));
      let fault = found.length === 0 ? missing : undefined;
      if (wrong !== undefined) fault = notAChoice(String(wrong), choices);
      if (answer !== undefined && !Array.isArray(answer)) fault = "Give a list of answers.";
      add(
        {
          key,
          label,
          ...(hint === undefined ? {} : { hint }),
          choices,
          several: true,
          value: given,
          given: answer !== undefined,
        },
        fault,
      );
      return found;
    },
  };

  return {
    ask,
    questions,
    unasked: () => Object.keys(answers).filter((key) => !questions.some((one) => one.key === key)),
  };
}
