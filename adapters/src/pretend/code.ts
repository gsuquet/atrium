import {
  type Change,
  type ChangeState,
  type Code,
  type Document,
  type Edit,
  type Json,
  type Preview,
  type Proposal,
  specIn,
  type Version,
  type Versions,
} from "@atrium/core";
import { file } from "./example.ts";

export interface PretendStart {
  documents: Readonly<Record<string, Document>>;
  versions: Readonly<Record<string, Versions>>;
  checks: "pass" | "wait";
}

type VersionEdit = Exclude<Edit, { kind: "write" }>;
type Merged = Extract<ChangeState, { state: "merged" }>;

const isReady = ({ checks, works, fits }: Preview) =>
  checks === "passed" && works !== false && fits;

function versionWanted({ previews, older }: Versions, edit: VersionEdit): Version | undefined {
  const versions = edit.kind === "back" ? older : previews.filter(isReady);
  const found = versions.find(({ id }) => id === edit.version);
  return found && { id: found.id, name: found.name, note: found.note };
}

function moveLive(versions: Versions | undefined, edit: VersionEdit): Versions | undefined {
  const next = versions && versionWanted(versions, edit);
  if (!versions || !next || versions.live?.id !== edit.live) return undefined;
  const { belongsTo, live, previews, older } = versions;
  return {
    belongsTo,
    live: next,
    previews: previews.filter(({ id }) => id !== next.id),
    older: [...(live ? [live] : []), ...older].filter(({ id }) => id !== next.id),
  };
}

export function pretendCode({ documents, versions, checks }: PretendStart) {
  let revision = 1;
  const files = new Map<string, Json>(Object.entries(documents));
  const repositories = new Map(Object.entries(versions));
  const changes: { change: Change; proposal: Proposal }[] = [];

  function buildFirst(path: string, document: Json) {
    const { repository } = specIn(document);
    if (typeof repository !== "string" || repositories.has(repository)) return;
    const live = {
      id: `first-${revision}`,
      name: "first-version",
      note: "What the main branch holds",
    };
    const belongsTo = { projects: [path.split("/")[1] ?? ""], file };
    repositories.set(repository, { belongsTo, live, previews: [], older: [] });
  }

  function merge({ edit, base, pressed: { at } }: Proposal): Merged | undefined {
    if (edit.kind === "write") {
      if (base !== String(revision)) return undefined;
      revision += 1;
      for (const [path, document] of Object.entries(edit.documents)) {
        files.set(path, document);
        buildFirst(path, document);
      }
      return { state: "merged", at, revision: String(revision) };
    }
    const { repository, version } = edit;
    const next = moveLive(repositories.get(repository), edit);
    if (!next) return undefined;
    repositories.set(repository, next);
    return { state: "merged", at, revision: version, repository };
  }

  const code: Code = {
    tool: "pretend",
    works: async () => true,
    read: async () => ({ revision: String(revision), documents: new Map(files) }),
    versions: async (asked) =>
      new Map([...repositories].filter(([repository]) => asked.includes(repository))),
    async save(proposal) {
      const { edit, pressed } = proposal;
      if (edit.kind !== "write") {
        const { belongsTo, previews = [] } = repositories.get(edit.repository) ?? {};
        if (!belongsTo?.projects.includes(pressed.project)) return "refused";
        const preview = previews.find(({ id }) => id === edit.version);
        if (edit.kind === "live" && preview && !isReady(preview)) return "moved";
      }
      const state = checks === "wait" ? ({ state: "checking" } as const) : merge(proposal);
      if (!state) return "moved";
      const id = String(changes.length + 1);
      changes.unshift({ change: { id, pressed: proposal.pressed, ...state }, proposal });
      return { id };
    },
    change: async (id) => changes.find(({ change }) => change.id === id)?.change,
    changes: async ({ by, projects, repositories: asked, last }) =>
      changes
        .filter(
          ({ proposal: { edit, pressed } }) =>
            (pressed.by === by || projects.includes(pressed.project)) &&
            (edit.kind === "write" || asked.includes(edit.repository)),
        )
        .slice(0, last)
        .map(({ change }) => change),
  };

  function finishChecks(id: string, failed?: string) {
    const found = changes.find(({ change }) => change.id === id);
    if (found?.change.state !== "checking") throw new Error(`Change ${id} waits for no check`);
    const { pressed } = found.change;
    const state: ChangeState =
      failed === undefined
        ? (merge(found.proposal) ?? { state: "stopped", because: "moved" })
        : { state: "stopped", because: "check", check: failed };
    found.change = { id, pressed, ...state };
  }

  return { code, finishChecks };
}
