import type { SignIn } from "@atrium/core";

export type People = Readonly<Record<string, readonly string[]>>;

export const pretendSignIn = (people: People): SignIn => ({
  tool: "pretend",
  works: async () => true,
  groupsOf: async (person) => (Object.hasOwn(people, person) ? people[person] : undefined),
  confirms: async () => "yes",
});
