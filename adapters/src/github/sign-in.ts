import type { SignIn } from "@atrium/core";
import { type Ask, GitHubFault } from "./client.ts";

const unknown: (string | undefined)[] = ["UNAUTHORIZED", "NOT_FOUND"];
const mayWrite = ["ADMIN", "MAINTAIN", "WRITE"];
const whoAsks = `query($owner: String!, $name: String!) {
  viewer { login }
  repository(owner: $owner, name: $name) { viewerPermission }
}`;

interface Found {
  viewer: { login: string };
  repository: { viewerPermission: string | null };
}

export interface Visitor {
  name: string;
  signIn: SignIn;
}

export async function visitorOf(ask: Ask, repository: string): Promise<Visitor | undefined> {
  try {
    const [owner, name] = repository.split("/");
    const { viewer, repository: seen } = await ask<Found>("sign in", whoAsks, { owner, name });
    const comesIn = mayWrite.includes(seen.viewerPermission ?? "");
    return {
      name: viewer.login,
      signIn: {
        tool: "GitHub",
        works: async () => true,
        groupsOf: async (person) => (comesIn && person === viewer.login ? [] : undefined),
        confirms: async ({ person }) => (comesIn && person === viewer.login ? "yes" : "no"),
      },
    };
  } catch (error) {
    if (error instanceof GitHubFault && unknown.includes(error.type)) return undefined;
    throw error;
  }
}
