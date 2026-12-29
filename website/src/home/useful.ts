import type { PathAnswer, PathId } from "@atrium/core";

const mostUseful: readonly PathId[] = [
  "component",
  "live",
  "project",
  "endpoint",
  "resource",
  "back",
  "reach",
  "bring",
  "retire",
];

export const useful = (paths: readonly PathAnswer[], amount: number) =>
  mostUseful
    .flatMap((id) => paths.find((path) => path.id === id && !path.obstacle) ?? [])
    .slice(0, amount);
