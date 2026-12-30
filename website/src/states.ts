import {
  type ComponentSeen,
  concerns,
  type EndpointSeen,
  type PreviewSeen,
  type ProjectSeen,
  type ResourceSeen,
  type Run,
  type Unsettled,
} from "@atrium/core";
import type { IconName } from "./components/icons.ts";
import type { RowContent } from "./components/Row.tsx";
import type { Status } from "./components/StatusMark.tsx";
import { hrefs } from "./router.ts";
import { isGone } from "./things.ts";

const runStatuses: Record<Run["state"], Status> = {
  saved: { state: "running", word: "Checking" },
  running: { state: "running", word: "Running" },
  done: { state: "works", word: "Done" },
  stopped: { state: "failed", word: "Stopped" },
};

const previewStatuses: Record<PreviewSeen["state"], Status> = {
  ready: { state: "ready", word: "Ready" },
  checking: { state: "running", word: "Checking" },
  stopped: { state: "failed", word: "Stopped" },
};

export const statusOfRun = ({ state }: Run) => runStatuses[state];
export const statusOfPreview = ({ state }: PreviewSeen) => previewStatuses[state];
export const isMoving = ({ state }: Run) => state === "saved" || state === "running";
export const retired: Status = { state: "not-yet", word: "Retired" };
export const closed: Status = { state: "not-yet", word: "Closed" };
export const mistake: Status = { state: "failed", word: "Mistake" };
export const changing: Status = { state: "running", word: "Changing" };
export const changeStopped: Status = { state: "failed", word: "Change stopped" };

export type Stopped = Extract<Run, { state: "stopped" }>;
export const isStopped = (run: Run): run is Stopped => run.state === "stopped";

export const changesOf = (changes: readonly Run[], thing: string) =>
  changes.filter((run) => concerns(run, thing));

export const isStanding = (run: Run): run is Stopped => isStopped(run) && !run.overtaken;

export const currentOf = (changes: readonly Run[]): Run | undefined =>
  changes.find(isMoving) ??
  changes.find((run) => isStanding(run) && run.stopped.by === "delivery") ??
  changes.find(isStanding);

const statusOfUnsettled = ({ state }: Unsettled) => (state === "moving" ? changing : changeStopped);

const statusOf = (change: Run | undefined, unsettled: Unsettled | undefined) => {
  if (change && isMoving(change)) return changing;
  return unsettled && statusOfUnsettled(unsettled);
};

export function statusOfThing(
  changes: readonly Run[],
  project: ProjectSeen,
  thing: ComponentSeen | ResourceSeen,
): Status | undefined {
  const change = currentOf(changesOf(changes, thing.name));
  const status = statusOf(change, thing.unsettled);
  if (status) return status;
  if (isGone(project) || isGone(thing)) return retired;
  return change && changeStopped;
}

export function statusOfEndpoint(
  changes: readonly Run[],
  project: ProjectSeen,
  { address, to, openTo, unsettled }: EndpointSeen,
): Status | undefined {
  const component = project.components.find(({ name }) => name === to);
  const change = currentOf(changesOf(changes, address));
  const status = statusOf(change, unsettled);
  if (status) return status;
  if (isGone(project) || (component && isGone(component))) return retired;
  if (openTo === "nobody") return closed;
  return change && changeStopped;
}

const typeIcons: Record<string, IconName> = {
  "web-app": "globe",
  service: "plug",
  "background-job": "play",
  "scheduled-task": "clock",
  database: "database",
  "file-storage": "hard-drive",
  queue: "list-checks",
  cache: "zap",
  "event-stream": "activity",
  analytics: "layers",
  "git-storage": "folder",
};

export const iconOfType = (type: string): IconName =>
  (Object.hasOwn(typeIcons, type) ? typeIcons[type] : undefined) ?? "package";

const placeIcons: Record<string, IconName> = {
  cloudflare: "cloudflare",
  "google-cloud": "google-cloud",
};

export const iconOfPlace = ({ id, home }: ProjectSeen["runs"]): IconName =>
  placeIcons[id] ?? (home ? "house" : "cloud");

const pathIcons: Record<string, IconName> = {
  project: "folder-plus",
  component: "package-plus",
  resource: "database",
  endpoint: "globe",
  live: "rocket",
  back: "undo-2",
  reach: "users",
  retire: "archive",
  bring: "refresh-cw",
};

export const iconOfPath = (path: string): IconName => pathIcons[path] ?? "waypoints";

export interface Waiting {
  project: string;
  component: ComponentSeen;
  preview: PreviewSeen;
}

const order: PreviewSeen["state"][] = ["stopped", "ready", "checking"];

export const waitingIn = (projects: readonly ProjectSeen[]): Waiting[] =>
  projects
    .filter(({ retired: gone }) => !gone)
    .flatMap(({ name, components }) =>
      components.flatMap((component) =>
        typeof component.versions === "object"
          ? component.versions.previews.map((preview) => ({ project: name, component, preview }))
          : [],
      ),
    )
    .sort((a, b) => order.indexOf(a.preview.state) - order.indexOf(b.preview.state));

export const waitingInWords = (waiting: readonly Waiting[]) =>
  order
    .map((state) => ({ state, all: waiting.filter(({ preview }) => preview.state === state) }))
    .filter(({ all }) => all.length > 0)
    .map(({ state, all }) => `${all.length} ${state}`)
    .join(", ");

export const rowOfWaiting = (
  { project, component, preview }: Waiting,
  from?: string,
): RowContent => ({
  icon: iconOfType(component.type),
  title: preview.name,
  detail:
    project === from
      ? `${component.name}. ${preview.state === "stopped" && preview.why ? preview.why : preview.note}`
      : `${component.name} in ${project}`,
  status: statusOfPreview(preview),
  href: hrefs.component(project, component.name, "versions"),
});

export const isUnread = (projects: readonly ProjectSeen[]) =>
  projects.some(({ components }) => components.some(({ versions }) => versions === "unknown"));

export const cannotRead = "Atrium cannot read every version now. Look again in a moment.";
