import type { Pressed, Saved } from "@atrium/core";
import { messageOf } from "../told.ts";
import { type Ask, GitHubFault, isForbidden } from "./client.ts";
import { type Place, place, placeOf, type Repository } from "./place.ts";
import {
  branchPrefix,
  cameLate,
  type Landed,
  notMerged,
  type Pull,
  pull,
  withItsCommit,
} from "./pulls.ts";
import { titleOf } from "./record.ts";

export interface Wanted {
  base: string;
  pressed: Pressed;
  body: string;
}

export interface Made {
  id: string;
  number: number;
  headRefOid: string;
  written: string;
  headRefName: string;
  baseRef: { target: { oid: string } };
}

interface Written {
  createCommitOnBranch?: { commit: { oid: string } };
  createPullRequest: { pullRequest: Omit<Made, "written"> };
}

export interface Newest {
  newest: { target: { history: { nodes: Landed[] } } };
}

export type Content = { files: object[] } | { commit: string };

interface Query {
  fields?: string;
  declared?: string;
  fragments?: string;
  variables?: object;
}

const inRepository = (fields: string, declared: string) =>
  `query($owner: String!, $name: String!${declared}) {
    repository(owner: $owner, name: $name) { ${place} ${fields} }
  }`;

export const newest = `newest: defaultBranchRef { target { ... on Commit {
  history(first: 5) { nodes { oid message committedDate } }
} } }`;

const readPull = `pullRequest(number: $number) { ${pull} } ${newest}`;

const propose = (more: string, mutation: string) => `mutation(
  $ref: CreateRefInput!, ${more} $pull: CreatePullRequestInput!
) {
  createRef(input: $ref) { clientMutationId }
  ${mutation}
  createPullRequest(input: $pull) { pullRequest {
    id number headRefOid headRefName baseRef { target { oid } }
  } }
}`;
const proposeFiles = propose(
  "$commit: CreateCommitOnBranchInput!,",
  "createCommitOnBranch(input: $commit) { commit { oid } }",
);
const proposeCommit = propose("", "");

export const mergeNow = `mutation($merge: MergePullRequestInput!) {
  mergePullRequest(input: $merge) { clientMutationId }
}`;
const mergeOnceChecked = `mutation($merge: EnablePullRequestAutoMergeInput!) {
  enablePullRequestAutoMerge(input: $merge) { clientMutationId }
}`;
const withdraw = `mutation($pull: UpdatePullRequestInput!, $refs: UpdateRefsInput!) {
  updatePullRequest(input: $pull) { clientMutationId }
  updateRefs(input: $refs) { clientMutationId }
}`;
const removeBranch = `mutation($refs: UpdateRefsInput!) {
  updateRefs(input: $refs) { clientMutationId }
}`;

export const pauses = [300, 900, 0];
const readyAlready = /(clean|unstable) status/;

export interface MergingSetting {
  ask: Ask;
  askToWrite: Ask;
  address: string;
  pause: (milliseconds: number) => Promise<void>;
  alone: boolean;
}

export function mergingIn({ ask, askToWrite, address, pause, alone }: MergingSetting) {
  const [owner, name] = address.split("/");
  let known: Place | undefined;

  async function inPlace<Found>(
    doing: string,
    { fields = "", declared = "", fragments = "", variables = {} }: Query = {},
  ) {
    const answer = await ask<{ repository: Repository & Found }>(
      doing,
      `${inRepository(fields, declared)} ${fragments}`,
      { owner, name, ...variables },
    );
    known = placeOf(answer.repository, { address, alone });
    return { found: answer.repository, main: known };
  }

  const look = async () => (await inPlace("look")).main;
  const lastSeen = async () => known ?? (await look());

  const without = ({ id, head: { length } }: Place, branch: string) => ({
    refs: {
      repositoryId: id,
      refUpdates: [{ name: `refs/heads/${branch}`, afterOid: "0".repeat(length) }],
    },
  });

  async function lookAt(number: number) {
    const { found, main } = await inPlace<{ pullRequest: Pull } & Newest>("follow", {
      fields: readPull,
      declared: ", $number: Int!",
      variables: { number },
    });
    return { pull: withItsCommit(found.pullRequest, found.newest.target.history.nodes), main };
  }

  async function proposed(place: Place, { base, pressed, body }: Wanted, content: Content) {
    const { id, branch } = place;
    const head = branchPrefix + crypto.randomUUID();
    const title = titleOf(pressed);
    const pull = {
      repositoryId: id,
      baseRefName: branch,
      headRefName: head,
      title,
      body: `${pressed.summary}. Pressed in Atrium by ${pressed.by}.`,
    };
    const ref = { repositoryId: id, name: `refs/heads/${head}` };
    const asked =
      "commit" in content
        ? askToWrite<Written>("propose", proposeCommit, {
            ref: { ...ref, oid: content.commit },
            pull,
          })
        : askToWrite<Written>("propose", proposeFiles, {
            ref: { ...ref, oid: base },
            commit: {
              branch: { repositoryNameWithOwner: address, branchName: head },
              expectedHeadOid: base,
              message: { headline: title, body },
              fileChanges: { additions: content.files },
            },
            pull,
          });
    try {
      const { createCommitOnBranch, createPullRequest } = await asked;
      const written =
        "commit" in content ? content.commit : (createCommitOnBranch?.commit.oid ?? "");
      return { ...createPullRequest.pullRequest, written };
    } catch (error) {
      if (!(error instanceof GitHubFault && error.about === "createRef")) {
        await askToWrite("take back", removeBranch, without(place, head)).catch(() => undefined);
      }
      throw error;
    }
  }

  async function merge(how: string, { id, number, written }: Made, { pressed, body }: Wanted) {
    const input = {
      pullRequestId: id,
      expectedHeadOid: written,
      mergeMethod: "SQUASH",
      commitHeadline: `${titleOf(pressed)} (#${number})`,
      commitBody: body,
    };
    await askToWrite("merge", how, { merge: input });
  }

  const takeBack = (
    place: Place,
    { id, headRefName }: Pick<Made, "id" | "headRefName">,
    pressed: Pressed,
    why: string,
    fault?: unknown,
  ) =>
    askToWrite("take back", withdraw, {
      pull: {
        pullRequestId: id,
        state: "CLOSED",
        title: `${why}: ${titleOf(pressed)}`,
        body: `${why}${fault ? `: ${messageOf(fault)}` : ""}. Atrium closed it.`,
      },
      ...without(place, headRefName),
    });

  async function bringIn(
    place: Place,
    made: Made,
    wanted: Wanted,
  ): Promise<number | "moved" | "refused"> {
    const { base, pressed } = wanted;
    if (made.headRefOid !== made.written) {
      const fault = new GitHubFault("Somebody else changed the branch");
      await takeBack(place, made, pressed, notMerged, fault);
      throw fault;
    }
    const { number } = made;
    let head = made.baseRef.target.oid;
    let how = place.mustPass.length > 0 ? mergeOnceChecked : mergeNow;
    let fault: unknown;
    for (const wait of pauses) {
      if (head !== base) break;
      try {
        await merge(how, made, wanted);
        return number;
      } catch (error) {
        fault = error;
      }
      if (isForbidden(fault)) {
        await takeBack(place, made, pressed, notMerged, fault);
        return "refused";
      }
      if (readyAlready.test(messageOf(fault))) how = mergeNow;
      await pause(wait);
      const seen = await lookAt(number).catch(() => undefined);
      if (seen?.pull.state === "MERGED" || seen?.pull.autoMergeRequest) return number;
      head = seen?.main.head ?? head;
    }
    if (head === base) {
      await takeBack(place, made, pressed, notMerged, fault);
      throw fault;
    }
    await takeBack(place, made, pressed, cameLate);
    return "moved";
  }

  async function save(
    place: Place,
    wanted: Wanted,
    content: Content,
  ): Promise<Exclude<Saved, { id: string }> | number> {
    let made: Made;
    try {
      made = await proposed(place, wanted, content);
    } catch (error) {
      if (isForbidden(error)) return "refused";
      throw error;
    }
    return bringIn(place, made, wanted);
  }

  return { inPlace, look, lastSeen, lookAt, save, takeBack };
}
