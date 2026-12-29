import type {
  AddAnswer,
  Answers,
  bell,
  Me,
  NewPasskeyAsk,
  Obstacle,
  PasskeysSeen,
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

export class NotSignedIn extends Blocked {
  constructor() {
    super({
      title: "You are not signed in",
      text: "Load the page again to sign in. Your answers stay in its address.",
    });
  }
}

export class Silent extends Blocked {}

export const isStopped = (error: unknown): error is Blocked =>
  error instanceof Blocked && !(error instanceof Silent);

export class NotThere extends Error {}

const readLimit = 15_000;
const pressLimit = 60_000;

async function ask<T>(address: string, init?: RequestInit, limit = readLimit): Promise<T> {
  const answer = await fetch(`/api/v1/${address}`, {
    ...init,
    headers: { ...init?.headers, "X-Requested-With": "XMLHttpRequest" },
    signal: AbortSignal.timeout(limit),
  });
  if (answer.ok) return answer.json();
  if (answer.status === 401) throw new NotSignedIn();
  if (answer.status === 409) throw new Blocked((await answer.json()).obstacle);
  if (answer.status === 404) throw new NotThere();
  const obstacle = await answer.json().then(
    (found) => found?.obstacle,
    () => undefined,
  );
  if (obstacle) throw new Silent(obstacle);
  throw new Error(`Atrium does not answer (${answer.status})`);
}

const send = <T>(address: string, body: object, limit?: number) =>
  ask<T>(
    address,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    limit,
  );

const pathAt = (path: string, step: "prepare" | "press") =>
  `paths/${encodeURIComponent(path)}/${step}`;

interface Pressing {
  answers: Answers;
  seen: string;
  typed?: string;
  proof?: string;
}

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
  press: (path: string, pressed: Pressing) =>
    send<PressAnswer>(pathAt(path, "press"), pressed, pressLimit),
  passkeys: () => ask<PasskeysSeen>("passkeys"),
  askForPasskey: () => send<NewPasskeyAsk>("passkeys/ask", {}),
  addPasskey: (added: { made: string; proof?: string }) => send<AddAnswer>("passkeys", added),
};
