import type { Change, Code, Proposal, Saved } from "@atrium/core";
import { type Ask, isMissing, type Told } from "./client.ts";
import type { Components } from "./components.ts";
import { documentsIn, type Entry, fileOf, isWritten } from "./files.ts";
import { mergingIn, type Newest, newest } from "./merging.ts";
import { notOneByOne } from "./place.ts";
import { changeIn, isCameLate, type Pull, pull, withItsCommit } from "./pulls.ts";
import { recordOf } from "./record.ts";

interface Page {
  nodes: Pull[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

const tree = (inside: string) => `name object {
  ... on Blob { text isTruncated }
  ... on Tree { entries { ${inside} } }
}`;
const entries = tree(tree(tree("name object { ... on Blob { text isTruncated } }")));

const readFiles = `files: defaultBranchRef { target { ... on Commit {
  tree { entries { ${entries} } }
} } }`;
const listPulls = `pullRequests(
  first: 100, after: $after, orderBy: { field: CREATED_AT, direction: DESC }
) {
  pageInfo { hasNextPage endCursor }
  nodes { ${pull} }
}
${newest}`;
const mostPages = 3;

const pressedAt = ({ pressed }: Change) => Date.parse(pressed.at);

export interface Setting {
  ask: Ask;
  askToWrite: Ask;
  repository: string;
  pause: (milliseconds: number) => Promise<void>;
  now: () => number;
  tell?: ((told: Told) => void) | undefined;
  alone?: boolean;
  components?: Components | undefined;
}

export function createCode({
  ask,
  askToWrite,
  repository,
  pause,
  now,
  tell,
  alone = false,
  components,
}: Setting): Code {
  const main = mergingIn({ ask, askToWrite, address: repository, pause, alone });
  const isOurs = ({ viewerDidAuthor }: Pull) => !alone || viewerDidAuthor;

  async function save(proposal: Proposal): Promise<Saved> {
    const { base, edit, pressed } = proposal;
    if (edit.kind !== "write") return components ? components.save(edit, pressed) : "refused";
    const place = await main.lastSeen();
    if (!place.oneByOne) {
      const fault = notOneByOne(repository);
      tell?.({ doing: "propose", milliseconds: 0, fault: fault.message });
      throw fault;
    }
    const other = Object.keys(edit.documents).find((path) => !isWritten(path));
    if (other !== undefined) {
      tell?.({ doing: "propose", milliseconds: 0, fault: `Atrium never writes ${other}` });
      return "refused";
    }
    const files = Object.entries(edit.documents).map(([path, document]) => ({
      path,
      contents: fileOf(document),
    }));
    const saved = await main.save(place, { base, pressed, body: recordOf(pressed) }, { files });
    return typeof saved === "number" ? { id: String(saved) } : saved;
  }

  const pageAfter = (after: string | null) =>
    main.inPlace<{ pullRequests: Page } & Newest>("list", listPulls, { after }, ", $after: String");

  async function* lastChanges(): AsyncGenerator<Change> {
    let page = await pageAfter(null);
    for (let read = 1; ; read += 1) {
      const { nodes, pageInfo } = page.found.pullRequests;
      const landed = page.found.newest.target.history.nodes;
      for (const one of nodes) {
        if (isCameLate(one) || !isOurs(one)) continue;
        const change = changeIn(withItsCommit(one, landed), page.main, now());
        if (change) yield change;
      }
      if (!pageInfo.hasNextPage || read === mostPages) return;
      page = await pageAfter(pageInfo.endCursor);
    }
  }

  async function described(isAsked: (change: Change) => boolean, last: number) {
    const found: Change[] = [];
    for await (const change of lastChanges()) {
      if (isAsked(change)) found.push(change);
      if (found.length === last) break;
    }
    return found;
  }

  return {
    tool: "GitHub",
    works: async () => (await main.look()).oneByOne,
    async read() {
      const { found, main: place } = await main.inPlace<{
        files: { target: { tree: { entries: Entry[] } } };
      }>("read", readFiles);
      const { entries } = found.files.target.tree;
      return { revision: place.head, documents: new Map(documentsIn(entries)) };
    },
    versions: async (repositories) => (await components?.versions(repositories)) ?? new Map(),
    save,
    async change(id) {
      if (!/^\d{1,9}$/.test(id)) return components?.change(id);
      try {
        const { pull, main: place } = await main.lookAt(Number(id));
        return isOurs(pull) ? changeIn(pull, place, now()) : undefined;
      } catch (error) {
        if (isMissing(error, "pullRequest")) return undefined;
        throw error;
      }
    },
    async changes({ by, projects, repositories, last }) {
      const isAsked = ({ pressed }: Change) =>
        pressed.by === by || projects.includes(pressed.project);
      const [own, moved = []] = await Promise.all([
        described(isAsked, last),
        components?.changes(repositories),
      ]);
      return [...own, ...moved.filter(isAsked)]
        .sort((one, other) => pressedAt(other) - pressedAt(one))
        .slice(0, last);
    },
  };
}
