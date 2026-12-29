import { GitHubFault } from "./client.ts";
import type { Main } from "./pulls.ts";

export interface Repository {
  id: string;
  autoMergeAllowed: boolean;
  defaultBranchRef: {
    name: string;
    target: { oid: string };
    rules: { nodes: { parameters: Partial<StatusChecks> | null }[] } | null;
  } | null;
}

interface StatusChecks {
  strictRequiredStatusChecksPolicy: boolean;
  requiredStatusChecks: { context: string }[];
}

export interface Place extends Main {
  id: string;
  branch: string;
  oneByOne: boolean;
}

export const place = `
  id autoMergeAllowed
  defaultBranchRef { name target { oid } rules(first: 100) { nodes { parameters {
    ... on RequiredStatusChecksParameters {
      strictRequiredStatusChecksPolicy requiredStatusChecks { context }
    }
  } } } }`;

export function placeOf(
  { id, autoMergeAllowed, defaultBranchRef }: Repository,
  { address, alone }: { address: string; alone: boolean },
): Place {
  if (!defaultBranchRef) throw new GitHubFault(`${address} has no commit yet`);
  const checks = (defaultBranchRef.rules?.nodes ?? []).flatMap(({ parameters }) =>
    parameters?.requiredStatusChecks ? [parameters] : [],
  );
  const mustPass = checks.flatMap(({ requiredStatusChecks = [] }) =>
    requiredStatusChecks.map(({ context }) => context),
  );
  const upToDate = checks.some(
    ({ strictRequiredStatusChecksPolicy: strict, requiredStatusChecks = [] }) =>
      strict && requiredStatusChecks.length > 0,
  );
  return {
    id,
    branch: defaultBranchRef.name,
    head: defaultBranchRef.target.oid,
    mustPass,
    oneByOne: mustPass.length === 0 ? !alone : upToDate && autoMergeAllowed,
  };
}

export const notOneByOne = (address: string) =>
  new GitHubFault(`${address} must merge by itself, and only what is checked and up to date`);
