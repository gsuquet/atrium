import type { Pressed, Version } from "@atrium/core";

const mark = "Atrium-Change: ";
const versionMark = "Atrium-Version: ";
const longest = 90;
const longestRecord = 200_000;

const isMoment = (value: unknown) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T[\d:.]{5,12}Z$/.test(value) &&
  !Number.isNaN(Date.parse(value));
const isText = (value: unknown): value is string => typeof value === "string";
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
    [path, by, project, summary, stays].every(isText) &&
    isMoment(at) &&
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

const skipsChecks = /\[(?=(skip|no|ci|actions)\b)/gi;

export const harmless = (text: string) => text.replace(skipsChecks, "(");

const written = (value: object) => JSON.stringify(value).replace(skipsChecks, "\\u005b");

export const recordOf = (pressed: Pressed) => mark + written(pressed);

const markedIn = (message: string, wanted: string) =>
  message
    .split("\n")
    .slice(1)
    .find((one) => one.startsWith(wanted));

export const lineIn = (message: string) => markedIn(message, mark);

function readIn(message: string, wanted: string): unknown {
  const line = markedIn(message, wanted);
  if (!line || line.length > longestRecord) return undefined;
  try {
    return JSON.parse(line.slice(wanted.length));
  } catch {
    return undefined;
  }
}

export function pressedIn(message: string): Pressed | undefined {
  const found = readIn(message, mark);
  return isPressed(found) ? found : undefined;
}

export const versionLine = ({ id, name, note }: Version) =>
  versionMark + written({ id, name, note });

export function versionInside(message: string): Version | undefined {
  const found = readIn(message, versionMark);
  if (!isFields(found)) return undefined;
  const { id, name, note } = found;
  return isText(id) && isText(name) && isText(note) ? { id, name, note } : undefined;
}
