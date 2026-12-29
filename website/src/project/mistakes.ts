import type { FaultSeen, ProjectSeen } from "@atrium/core";
import type { Mistake } from "../components/Mistakes.tsx";
import { hrefs } from "../router.ts";
import { sentence } from "../words.ts";

export const mistakesOf = (
  faults: readonly FaultSeen[],
  projects: readonly ProjectSeen[],
): Mistake[] =>
  faults.map(({ path, text, project }) => {
    if (project === undefined) return { path, text };
    return projects.some(({ name }) => name === project)
      ? { path, text, action: { label: `Open ${project}`, href: hrefs.project(project) } }
      : { path, text: `${sentence(text)} Of the project ${project}.` };
  });
