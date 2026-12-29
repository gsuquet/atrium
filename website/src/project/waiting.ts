import type { ProjectSeen } from "@atrium/core";
import type { RowContent } from "../components/Row.tsx";
import { hrefs } from "../router.ts";
import { iconOfType, statusOfPreview, waitingIn } from "../states.ts";
import { count, list } from "../words.ts";

export const cannotRead = "Atrium cannot read the versions now. Look again in a moment.";

export const isUnread = ({ components }: ProjectSeen) =>
  components.some(({ versions }) => versions === "unknown");

export const waitingRows = (project: ProjectSeen): RowContent[] =>
  waitingIn([project]).map(({ component, preview }) => ({
    title: preview.name,
    detail: `${component.name}, ${preview.note}`,
    icon: iconOfType(component.type),
    status: statusOfPreview(preview),
    href: hrefs.component(project.name, component.name, "versions"),
  }));

export function waitingWords(project: ProjectSeen) {
  const waiting = waitingIn([project]);
  if (waiting.length === 0) return isUnread(project) ? "Not known now" : "No change waits";
  return count(waiting.length, "change waits", "changes wait");
}

export function waitingDetail(project: ProjectSeen) {
  if (isUnread(project)) return cannotRead;
  const waiting = waitingIn([project]);
  const states = (["stopped", "ready", "checking"] as const)
    .map((state) => ({ state, all: waiting.filter(({ preview }) => preview.state === state) }))
    .filter(({ all }) => all.length > 0);
  return states.length > 0
    ? list(states.map(({ state, all }) => `${all.length} ${state}`))
    : "See what changed";
}
