import type { ComponentSeen, PreviewSeen, ProjectSeen, ResourceSeen, Run } from "@atrium/core";
import type { IconName } from "./components/icons.ts";
import type { Status } from "./components/StatusMark.tsx";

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

const typeIcons: Record<ComponentSeen["type"] | ResourceSeen["type"], IconName> = {
  "web-app": "globe",
  service: "plug",
  "background-job": "play",
  "scheduled-task": "clock",
  database: "database",
  "file-storage": "hard-drive",
  queue: "list-checks",
  cache: "zap",
};

export const iconOfType = (type: keyof typeof typeIcons) => typeIcons[type];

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
