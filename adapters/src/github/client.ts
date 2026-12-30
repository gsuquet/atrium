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

export const isMissing = (error: unknown, about: string) =>
  error instanceof GitHubFault && error.type === "NOT_FOUND" && error.about === about;

export const pullName = "pull_";

const isOneMissing = (path: (string | number)[], type?: string) =>
  type === "NOT_FOUND" && String(path.at(-1)).startsWith(pullName);

const isHidden = (path: (string | number)[] = [], message = "", type?: string) =>
  isOneMissing(path, type) ||
  path.includes("statusCheckRollup") ||
  (path.at(-1) === "rules" && message.startsWith("Upgrade to GitHub"));

async function answerOf(response: Response): Promise<Answer> {
  if (response.ok) return response.json() as Promise<Answer>;
  await response.body?.cancel();
  const type = response.status === 401 ? "UNAUTHORIZED" : undefined;
  throw new GitHubFault(`GitHub answered ${response.status}`, type);
}

export function connectTo({
  token,
  fetch = (url, init) => globalThis.fetch(url, init),
  tell,
  patience = 10_000,
}: Connection): Ask {
  async function ask<Data>(query: string, variables: object): Promise<Data> {
    const key = typeof token === "string" ? token : await token();
    const response = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "User-Agent": "atrium",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(patience),
    });
    const { data, errors } = await answerOf(response);
    const first = errors?.find(({ path, message, type }) => !isHidden(path, message, type));
    if (first) throw new GitHubFault(first.message, first.type, first.path?.at(-1));
    return data as Data;
  }

  return async (doing, query, variables = {}) => {
    const start = performance.now();
    const passed = () => Math.round(performance.now() - start);
    try {
      const data = await ask<never>(query, variables);
      tell?.({ doing, milliseconds: passed() });
      return data;
    } catch (error) {
      tell?.({ doing, milliseconds: passed(), fault: String((error as Error).message) });
      throw error;
    }
  };
}
