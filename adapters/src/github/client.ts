export interface Told {
  doing: string;
  milliseconds: number;
  fault?: string;
}

export interface Connection {
  token: string | (() => Promise<string>);
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  tell?: (told: Told) => void;
  patience?: number;
}

export type Ask = <Data>(doing: string, query: string, variables?: object) => Promise<Data>;

export type AskMany = <Data>(
  doing: string,
  query: string,
  variables: object,
) => Promise<{ found: ReadonlyMap<string, Data | null>; unread: ReadonlySet<string> }>;

export type Post = <Data>(doing: string, path: string, body: object) => Promise<Data>;

interface Answer {
  data?: unknown;
  errors?: { type?: string; path?: (string | number)[]; message: string }[];
}

export class GitHubFault extends Error {
  readonly type: string | undefined;
  readonly about: string | number | undefined;

  constructor(message: string, type?: string, about?: string | number) {
    super(message);
    this.type = type;
    this.about = about;
  }
}

const key = /^(gh[a-z]|github_pat)_[\w.-]{20,1000}$/;

export const isKey = (text: string) => key.test(text);

export const isForbidden = (error: unknown) =>
  error instanceof GitHubFault && error.type === "FORBIDDEN";

const isClosed = (type?: string) => type === "NOT_FOUND" || type === "FORBIDDEN";

export const isMissing = (error: unknown, about: string) =>
  error instanceof GitHubFault && error.type === "NOT_FOUND" && error.about === about;

export const messageOf = (fault: unknown) =>
  fault instanceof Error ? fault.message : String(fault);

export const pullName = "pull_";

const isOneMissing = (path: (string | number)[], type?: string) =>
  type === "NOT_FOUND" && String(path.at(-1)).startsWith(pullName);

const isHidden = (path: (string | number)[] = [], message = "", type?: string) =>
  isOneMissing(path, type) ||
  path.includes("statusCheckRollup") ||
  path.includes("deployments") ||
  (path.at(-1) === "rules" && message.startsWith("Upgrade to GitHub"));

async function answerOf(response: Response): Promise<Answer> {
  if (response.ok) return response.json() as Promise<Answer>;
  await response.body?.cancel();
  const type = response.status === 401 ? "UNAUTHORIZED" : undefined;
  throw new GitHubFault(`GitHub answered ${response.status}`, type);
}

function timed<Data>(
  { tell }: Pick<Connection, "tell">,
  doing: string,
  work: () => Promise<Data>,
): Promise<Data> {
  const start = performance.now();
  const passed = () => Math.round(performance.now() - start);
  return work().then(
    (data) => {
      tell?.({ doing, milliseconds: passed() });
      return data;
    },
    (error: unknown) => {
      tell?.({ doing, milliseconds: passed(), fault: messageOf(error) });
      throw error;
    },
  );
}

async function send(
  { token, fetch = (url, init) => globalThis.fetch(url, init), patience = 10_000 }: Connection,
  path: string,
  body: object,
): Promise<Response> {
  const key = typeof token === "string" ? token : await token();
  return fetch(`https://api.github.com/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "User-Agent": "atrium",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(patience),
  });
}

export function connectTo(connection: Connection): Ask {
  async function ask<Data>(query: string, variables: object): Promise<Data> {
    const { data, errors } = await answerOf(
      await send(connection, "graphql", { query, variables }),
    );
    const first = errors?.find(({ path, message, type }) => !isHidden(path, message, type));
    if (first) throw new GitHubFault(first.message, first.type, first.path?.at(-1));
    return data as Data;
  }
  return (doing, query, variables = {}) =>
    timed(connection, doing, () => ask<never>(query, variables));
}

const longestAnswer = 2_000_000;

async function shortAnswerOf(response: Response): Promise<Answer> {
  if (!response.ok) return answerOf(response);
  const text = await response.text();
  if (text.length > longestAnswer) throw new GitHubFault("GitHub answered too much");
  return JSON.parse(text);
}

export function connectToMany(connection: Connection): AskMany {
  async function ask<Data>(query: string, variables: object) {
    const { data, errors = [] } = await shortAnswerOf(
      await send(connection, "graphql", { query, variables }),
    );
    if (!data) throw new GitHubFault(errors[0]?.message ?? "GitHub answered nothing");
    const found = new Map(Object.entries(data as Record<string, Data | null>));
    const unread = new Set<string>();
    if (errors.some(({ path }) => !path)) {
      const told = new Set(errors.map(({ path }) => path?.[0]));
      for (const [about, one] of found) if (one === null && !told.has(about)) unread.add(about);
    }
    for (const { path, message, type } of errors) {
      if (isHidden(path, message, type)) continue;
      const about = String(path?.[0] ?? "versions");
      connection.tell?.({ doing: `read ${about}`, milliseconds: 0, fault: message });
      found.delete(about);
      if (path && !isClosed(type)) unread.add(about);
    }
    return { found, unread };
  }
  return (doing, query, variables) => timed(connection, doing, () => ask<never>(query, variables));
}

const isRefusal = ({ status, headers }: Response) =>
  status === 403 && !headers.has("retry-after") && headers.get("x-ratelimit-remaining") !== "0";

export function postTo(connection: Connection): Post {
  async function post<Data>(path: string, body: object): Promise<Data> {
    const response = await send(connection, path, body);
    if (response.ok) return response.json() as Promise<Data>;
    await response.body?.cancel();
    const type = isRefusal(response) ? "FORBIDDEN" : undefined;
    throw new GitHubFault(`GitHub answered ${response.status}`, type);
  }
  return (doing, path, body) => timed(connection, doing, () => post<never>(path, body));
}
