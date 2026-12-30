import type { ProjectSeen } from "@atrium/core";
import { isClosed, isGone, isThere } from "../things.ts";

export function openAddresses(project: ProjectSeen) {
  if (isGone(project)) return [];
  const running = project.components.filter(isThere).map(({ name }) => name);
  return project.endpoints.filter((one) => !isClosed(one) && running.includes(one.to));
}
