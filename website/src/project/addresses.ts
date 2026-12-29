import type { ProjectSeen } from "@atrium/core";

export function openAddresses({ components, endpoints, retired }: ProjectSeen) {
  if (retired) return [];
  const running = components.filter((component) => !component.retired).map(({ name }) => name);
  return endpoints.filter(({ to, openTo }) => openTo !== "nobody" && running.includes(to));
}
