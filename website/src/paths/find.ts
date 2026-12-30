import type { PathAnswer, PathId } from "@atrium/core";

const otherWords: Record<PathId, string> = {
  project: "create new begin",
  component: "create new web site page app program service background job scheduled task",
  resource: "create new database file photos queue cache event stream analytics git",
  endpoint: "create new domain url web address publish",
  live: "deploy release publish promote version",
  back: "undo rollback revert previous older",
  reach: "share private public everyone internet",
  retire: "delete remove stop close end",
  bring: "undo restore recover again",
};

const wordsIn = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

export function pathsFor(find: string, paths: readonly PathAnswer[]): PathAnswer[] {
  const asked = wordsIn(find);
  return paths.filter(({ id, name, gives }) => {
    const known = wordsIn(`${name} ${gives} ${otherWords[id]}`);
    return asked.every((word) => known.some((one) => one.startsWith(word)));
  });
}
