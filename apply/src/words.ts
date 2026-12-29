import type { Wanted } from "@atrium/core";
import { type Plan, type ProjectPlan, type Step, storeWords } from "./plan.ts";

const people = {
  internet: "everyone on the internet, without a sign-in",
  "sign-in": "everyone who signs in",
  platform: "everyone on the platform",
  projects: "the other projects of its owner",
  nobody: "nobody",
} as const;

export function wordsFor(step: Step): string {
  switch (step.do) {
    case "make worker":
      return `Make the Worker ${step.name}`;
    case "make store":
      return `Make the ${storeWords[step.type]} ${step.name}`;
    case "guard address":
      return step.open === undefined
        ? `Close ${step.address}`
        : `Let ${people[step.open]} open ${step.address}`;
    case "guard worker":
      return step.rule === undefined
        ? `Let nobody reach ${step.worker} any more`
        : `Ask for a sign-in in front of ${step.worker}, its previews and its workers.dev address`;
    case "attach":
      return `Lead ${step.address} to ${step.worker}`;
    case "detach":
      return `Take ${step.address} away`;
  }
}

export const clean = (text: string) =>
  text.replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, " ").replaceAll("##[", "## [");

const line = (sign: string, text: string) => `  ${sign} ${clean(text)}`;

function linesOf({ project, closes, steps, waits, stops, notes }: ProjectPlan): string[] {
  const lines = [
    ...stops.map((text) => line("Stopped:", text)),
    ...[...closes, ...steps].map((step) => line("Change:", wordsFor(step))),
    ...waits.map((text) => line("Waits:", text)),
    ...notes.map((text) => line("Left alone:", text)),
  ];
  return [clean(`Project ${project}`), ...(lines.length > 0 ? lines : ["  Nothing to change"])];
}

export const linesOfPlan = ({ projects, stops, notes }: Plan): string[] => [
  ...(stops.length > 0 ? ["The platform", ...stops.map((text) => line("Stopped:", text))] : []),
  ...projects.flatMap(linesOf),
  ...(notes.length > 0
    ? ["What Git does not ask for", ...notes.map((text) => line("Left alone:", text))]
    : []),
];

export function linesOfWanted(
  { components, resources, endpoints }: Wanted,
  { projects, stops }: Plan,
): string[] {
  const kept = (retired: { until: string } | undefined) =>
    retired ? `, retired, kept until ${retired.until}` : "";
  return [
    ...[...stops, ...projects.flatMap((one) => one.stops)].map((text) => line("Stopped:", text)),
    ...components
      .filter(({ elsewhere }) => !elsewhere)
      .map(({ name, project, retired }) =>
        line("Worker:", `${name} of ${project}${kept(retired)}`),
      ),
    ...resources.map(({ name, project, type, retired }) =>
      line(`${storeWords[type]}:`, `${name} of ${project}${kept(retired)}`),
    ),
    ...endpoints
      .filter(({ elsewhere }) => !elsewhere)
      .map(({ address, to, openTo, kept }) =>
        kept
          ? line("Left alone:", `the platform keeps ${address} for itself`)
          : line("Address:", `${address} leads to ${to}, open to ${people[openTo]}`),
      ),
  ];
}
