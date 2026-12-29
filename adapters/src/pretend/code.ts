import type {
  Change,
  ChangeState,
  Code,
  Document,
  Edit,
  Json,
  Proposal,
  Version,
  Versions,
} from "@atrium/core";

export interface PretendStart {
  documents: Readonly<Record<string, Document>>;
  versions: Readonly<Record<string, Versions>>;
  checks: "pass" | "wait";
}

type VersionEdit = Exclude<Edit, { kind: "write" }>;

function versionWanted({ previews, older }: Versions, edit: VersionEdit): Version | undefined {
  if (edit.kind === "back") return older.find(({ revision }) => revision === edit.revision);
  const preview = previews.find(
    ({ name, revision }) => name === edit.preview && revision === edit.revision,
  );
  return preview && { name: preview.name, note: preview.note, revision: preview.revision };
}

function moveLive(versions: Versions | undefined, edit: VersionEdit): Versions | undefined {
  const next = versions && versionWanted(versions, edit);
  if (!versions || !next || versions.live?.revision !== edit.live) return undefined;
  const { live, previews, older } = versions;
  return {
    live: next,
    previews: previews.filter(({ revision }) => revision !== next.revision),
    older: [...(live ? [live] : []), ...older].filter(({ revision }) => revision !== next.revision),
  };
}

export function pretendCode({ documents, versions, checks }: PretendStart) {
  let revision = 1;
  const files = new Map<string, Json>(Object.entries(documents));
  const repositories = new Map(Object.entries(versions));
  const changes: { change: Change; proposal: Proposal }[] = [];

  function merged({ edit, base }: Proposal): boolean {
    if (edit.kind === "write") {
      if (base !== String(revision)) return false;
      revision += 1;
      for (const [path, document] of Object.entries(edit.documents)) files.set(path, document);
      return true;
    }
    const next = moveLive(repositories.get(edit.repository), edit);
    if (next) repositories.set(edit.repository, next);
    return next !== undefined;
  }

  const code: Code = {
    tool: "pretend",
    works: async () => true,
    read: async () => ({ revision: String(revision), documents: new Map(files) }),
    versions: async (asked) =>
      new Map([...repositories].filter(([repository]) => asked.includes(repository))),
    async save(proposal) {
      const state: ChangeState = { state: checks === "wait" ? "checking" : "merged" };
      if (state.state === "merged" && !merged(proposal)) return "moved";
      const id = String(changes.length + 1);
      changes.unshift({ change: { id, pressed: proposal.pressed, ...state }, proposal });
      return { id };
    },
    change: async (id) => changes.find(({ change }) => change.id === id)?.change,
    changes: async () => changes.map(({ change }) => change),
  };

  function finishChecks(id: string, failed?: string) {
    const found = changes.find(({ change }) => change.id === id);
    if (found?.change.state !== "checking") throw new Error(`Change ${id} waits for no check`);
    const { pressed } = found.change;
    if (failed !== undefined) {
      found.change = { id, pressed, state: "stopped", because: "check", check: failed };
    } else if (merged(found.proposal)) {
      found.change = { id, pressed, state: "merged" };
    } else {
      found.change = { id, pressed, state: "stopped", because: "moved" };
    }
  }

  return { code, finishChecks };
}
