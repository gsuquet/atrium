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

export function meant(written: string): string {
  const [first = "", ...rest] = written.split(":");
  const isGroup = rest.length > 0 && isAlmost(first.trim(), word);
  return isGroup ? asGroup(rest.join(":").trim()) : written;
}

export function readName(written: string, field: string): string {
  if (meant(written) !== written || written === mark) {
    throw new Unreadable(`${field} is “${written}”, a group is written as ${asGroup("makers")}`);
  }
  return written;
}
