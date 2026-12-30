import { isAlmost, Unreadable } from "./documents.ts";

const word = "group";
const mark = `${word}:`;

export const asGroup = (group: string) => `${mark}${group}`;

export const groupIn = (name: string): string | undefined =>
  name.startsWith(mark) ? name.slice(mark.length) : undefined;

export function called(owner: string): string {
  const group = groupIn(owner);
  return group === undefined ? owner : `the group ${group}`;
}

export function calledFirst(owner: string): string {
  const group = groupIn(owner);
  return group === undefined ? owner : `The group ${group}`;
}

export const whoOwns = (owner: string, project: string) =>
  `${called(owner)}, ${groupIn(owner) === undefined ? "who" : "which"} owns ${project}`;

export const isGroupWord = (written: string) => isAlmost(written.trim(), word);

export function meant(written: string): string | undefined {
  const [first = "", ...rest] = written.split(":");
  if (rest.length > 0 && isGroupWord(first)) {
    const group = rest.join(":").trim();
    return group === "" ? undefined : asGroup(group);
  }
  return written === "" || /[\s:/]/.test(written) ? undefined : written;
}

export function readName(written: string, field: string): string {
  if (meant(written) === written) return written;
  throw new Unreadable(
    `${field} is “${written}”, write the name of a person, or a group as ${asGroup("makers")}`,
  );
}
