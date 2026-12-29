import type {
  Answers,
  bell,
  Me,
  Obstacle,
  PathAnswer,
  PlatformSeen,
  PortStatus,
  Preparation,
  PressAnswer,
  ProjectsSeen,
  Run,
} from "@atrium/core";

export class Blocked extends Error {
  readonly obstacle: Obstacle;

  constructor(obstacle: Obstacle) {
    super(obstacle.title);
    this.obstacle = obstacle;
  }
}

export class NotThere extends Error {}

async function ask<T>(address: string, init?: RequestInit): Promise<T> {
  const answer = await fetch(`/api/v1/${address}`, init);
  if (answer.ok) return answer.json();
  if (answer.status === 409) throw new Blocked((await answer.json()).obstacle);
  if (answer.status === 404) throw new NotThere();
  throw new Error(`Atrium does not answer (${answer.status})`);
}

const send = <T>(address: string, body: object) =>
  ask<T>(address, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const pathAt = (path: string, step: "prepare" | "press") =>
  `paths/${encodeURIComponent(path)}/${step}`;

export type Bell = ReturnType<typeof bell>;

export const api = {
  me: () => ask<Me>("me"),
  projects: () => ask<ProjectsSeen>("projects"),
  platform: () => ask<PlatformSeen>("platform"),
  status: () => ask<{ ports: PortStatus[] }>("status"),
  paths: () => ask<PathAnswer[]>("paths"),
  changes: () => ask<Run[]>("changes"),
  change: (id: string) => ask<Run>(`changes/${encodeURIComponent(id)}`),
  notices: (muted: readonly string[]) =>
    ask<Bell>(
      muted.length > 0
        ? `notices?${new URLSearchParams(muted.map((project) => ["muted", project]))}`
        : "notices",
    ),
  prepare: (path: string, answers: Answers) =>
    send<Preparation>(pathAt(path, "prepare"), { answers }),
  press: (path: string, pressed: { answers: Answers; seen: string; typed?: string }) =>
    send<PressAnswer>(pathAt(path, "press"), pressed),
};
