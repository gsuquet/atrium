import type { Pressed } from "@atrium/core";

const mark = "Atrium-Change: ";
const longest = 90;

const isText = (value: unknown) => typeof value === "string";
const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const areTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
const isRow = (value: unknown) => isFields(value) && isText(value.name) && isText(value.value);
const isAnswers = (value: unknown) =>
  isFields(value) && Object.values(value).every((answer) => isText(answer) || areTexts(answer));
const isUndo = (value: unknown) =>
  isFields(value) &&
  (isText(value.never) || (isText(value.text) && isText(value.path) && isAnswers(value.answers)));

function isPressed(value: unknown): value is Pressed {
  if (!isFields(value)) return false;
  const { path, by, at, project, summary, stays, things, steps, done, answers, undo } = value;
  return (
    [path, by, at, project, summary, stays].every(isText) &&
    areTexts(things) &&
    areTexts(steps) &&
    steps.length === 2 &&
    isFields(done) &&
    isText(done.title) &&
    Array.isArray(done.rows) &&
    done.rows.every(isRow) &&
    isAnswers(answers) &&
    isUndo(undo)
  );
}

export function titleOf({ project, summary }: Pressed): string {
  const title = `feat(${project}): ${summary.charAt(0).toLowerCase()}${summary.slice(1)}`;
  return title.length > longest ? `${title.slice(0, longest - 1)}…` : title;
}

export const recordOf = (pressed: Pressed) => mark + JSON.stringify(pressed);

export const lineIn = (message: string) => message.split("\n").find((one) => one.startsWith(mark));

export function pressedIn(message: string): Pressed | undefined {
  const line = lineIn(message);
  if (!line) return undefined;
  try {
    const found: unknown = JSON.parse(line.slice(mark.length));
    return isPressed(found) ? found : undefined;
  } catch {
    return undefined;
  }
}
