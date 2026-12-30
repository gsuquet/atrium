import {
  type Adapter,
  type Adapters,
  type Change,
  type Document,
  type Edit,
  filesOf,
  type MergedChange,
  type Port,
  type Pressed,
  type Progress,
  type Saved,
  type SignIn,
  type Version,
  versionOf,
} from "@atrium/core";
import { describe, expect, it } from "vitest";

export function keepsTheContractOf(port: Port, adapter: Adapter) {
  describe(`${adapter.tool}, as the ${port} port`, () => {
    it("names its tool", () => {
      expect(adapter.tool).not.toBe("");
    });

    it("says whether its tool works", async () => {
      expect(await adapter.works()).toBeTypeOf("boolean");
    });
  });
}

export interface SignInStart {
  signIn: SignIn;
  known: Readonly<Record<string, readonly string[]>>;
  unknown: string;
}

export function keepsTheContractOfSignIn(tool: string, begin: () => SignInStart) {
  describe(`${tool}, as the sign-in port, which knows who comes in`, () => {
    it("gives the groups of each person who may come in, also when there is none", async () => {
      const { signIn, known } = begin();
      for (const [person, groups] of Object.entries(known)) {
        expect(await signIn.groupsOf(person)).toEqual(groups);
      }
    });

    it("does not know anybody else", async () => {
      const { signIn, unknown } = begin();
      for (const name of [unknown, "", "constructor"]) {
        expect(await signIn.groupsOf(name)).toBeUndefined();
      }
    });
  });
}

const pressed: Pressed = {
  path: "project",
  answers: { name: "garden", use: ["one", "two"] },
  by: "sam",
  at: "2026-12-29T12:00:00Z",
  project: "garden",
  things: ["project:garden"],
  summary: "Start a project called garden",
  steps: ["Its space is prepared", "garden is ready"],
  done: { title: "garden is ready", rows: [{ name: "Runs", value: "At home" }] },
  stays: "Nothing else changed",
  undo: { text: "Retire it", path: "retire", answers: { what: "project:garden" } },
};

const garden = "projects/garden/project.yaml";
const more = { note: "by hand" };
const gardenOf = (owner: string, extra: Document = {}) =>
  filesOf({ [garden]: { owner, members: {}, privacy: "private", runs: "home", ...extra } });
const kim = filesOf({ "people/kim.yaml": {} });
const write = (owner: string, extra: Document = {}) =>
  ({
    kind: "write",
    documents: {
      ...gardenOf(owner, extra),
      ...filesOf({
        "projects/garden/resources/garden-db.yaml": {
          type: "database",
          gigabytes: 5,
          runs: "home",
          hot: true,
          used: ["plants", "123"],
        },
      }),
    },
  }) satisfies Edit;

export interface Start {
  adapters: Pick<Adapters, "code">;
  settle(id: string, failed?: string): void | Promise<void>;
}

export interface VersionsStart extends Start {
  repository: string;
  another: string;
}

export interface DeliveryStart extends VersionsStart {
  component: string;
  adapters: Pick<Adapters, "code" | "delivery">;
  deliver(id: string, progress: Progress): void | Promise<void>;
}

type Begin<S> = () => S | Promise<S>;

const asked = { by: pressed.by, projects: [], last: 50 };

const pressedFor = ({ kind }: Edit, things: readonly string[]): Pressed => ({
  ...pressed,
  things,
  ...(kind === "write" ? {} : { path: kind }),
});

async function proposed(
  { adapters: { code } }: Start,
  edit: Edit,
  base?: string,
  things = pressed.things,
) {
  const revision = base ?? (await code.read()).revision;
  return code.save({ edit, base: revision, pressed: pressedFor(edit, things) });
}

async function settled({ adapters: { code }, settle }: Start, saved: Saved, failed?: string) {
  if (saved === "moved") return saved;
  if (saved === "refused") throw new Error("It was refused");
  if ((await code.change(saved.id))?.state === "checking") await settle(saved.id, failed);
  const change = await code.change(saved.id);
  if (!change || change.state === "checking") throw new Error("The change does not end");
  return change;
}

async function merge(start: Start, edit: Edit, things?: readonly string[]): Promise<MergedChange> {
  const change = await settled(start, await proposed(start, edit, undefined, things));
  if (change === "moved" || change.state !== "merged") throw new Error("It was not merged");
  return change;
}

const wasLate = (found: Change | "moved") =>
  found === "moved" || (found.state === "stopped" && found.because === "moved");

async function onlyTheFirstOf(start: Start, first: Edit, second: Edit, revision: string) {
  const one = await proposed(start, first, revision);
  const other = await proposed(start, second, revision);
  expect(await settled(start, one)).toMatchObject({ state: "merged" });
  expect(wasLate(await settled(start, other))).toBe(true);
}

const sameContent = ({ id, name, note }: Version) => expect.objectContaining({ id, name, note });

async function versionsOf({ adapters: { code }, repository }: VersionsStart) {
  const versions = (await code.versions([repository])).get(repository);
  if (!versions) throw new Error(`${repository} has no versions`);
  return versions;
}

async function readyVersions(start: VersionsStart) {
  const versions = await versionsOf(start);
  const { live, previews, older } = versions;
  const preview = previews.find(
    ({ works, checks, fits }) => works !== false && checks === "passed" && fits,
  );
  const [before] = older;
  if (!live || !preview || !before) {
    throw new Error("It must start with a live version, an older one and a preview that is ready");
  }
  const { id, name, note } = preview;
  return { versions, live, preview: { id, name, note }, before };
}

export function keepsTheContractOfCode(tool: string, begin: Begin<Start>) {
  describe(`${tool}, as the code port, which keeps every change`, () => {
    it("merges a change of several documents, at a new revision, with what was pressed", async () => {
      const start = await begin();
      const { code } = start.adapters;
      const before = await code.read();
      const change = await merge(start, write("sam", more));
      expect(change).toEqual({
        id: expect.any(String),
        pressed,
        state: "merged",
        at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
        revision: expect.any(String),
      });

      const after = await code.read();
      expect(after.revision).not.toBe(before.revision);
      const { documents } = write("sam", more);
      expect(Object.fromEntries(after.documents)).toEqual({
        ...Object.fromEntries(before.documents),
        ...documents,
      });
      expect(change.revision).toBe(after.revision);
    });

    it("writes a document whole: a field that is left out is gone", async () => {
      const start = await begin();
      const retired = { since: "2026-12-29" };
      await merge(start, write("sam", { retired }));
      expect((await start.adapters.code.read()).documents.get(garden)).toEqual(
        gardenOf("sam", { retired })[garden],
      );
      await merge(start, write("sam"));
      const { documents } = await start.adapters.code.read();
      expect(documents.get(garden)).toEqual(gardenOf("sam")[garden]);
    });

    it("lets only the first of two changes made from the same revision in", async () => {
      const start = await begin();
      const { code } = start.adapters;
      const { revision } = await code.read();
      const first = await proposed(start, write("sam"), revision);
      expect(await settled(start, first)).toMatchObject({ state: "merged" });
      const { documents } = await code.read();
      const elsewhere = { kind: "write", documents: kim } as const;
      for (const late of [write("lea", more), elsewhere]) {
        const second = await proposed(start, late, revision);
        expect(wasLate(await settled(start, second))).toBe(true);
      }
      expect((await code.read()).documents).toEqual(documents);
    });

    it("lists the last changes, the last one first, and does not know another", async () => {
      const start = await begin();
      const { code } = start.adapters;
      const first = await merge(start, write("sam"));
      const second = await merge(start, write("lea"));
      const list = (most: number) => code.changes({ ...asked, repositories: [], last: most });
      expect((await list(2)).map(({ id }) => id)).toEqual([second.id, first.id]);
      expect(await list(1)).toEqual([second]);
      expect(await code.change(first.id)).toEqual(first);
      expect(await code.change("a change that never was")).toBeUndefined();
    });

    it("counts only the changes of a person and of the projects they may look at", async () => {
      const start = await begin();
      const { code } = start.adapters;
      const mine = await merge(start, write("sam"));
      const { revision: base } = await code.read();
      const others = { ...pressed, by: "lea", project: "shop" };
      const saved = await code.save({ edit: write("lea"), base, pressed: others });
      const theirs = await settled(start, saved);
      const list = (by: string, projects: string[]) =>
        code.changes({ by, projects, repositories: [], last: 1 });
      expect(await list("sam", [])).toEqual([mine]);
      expect(await list("sam", ["shop"])).toEqual([theirs]);
      expect(await list("kim", ["garden"])).toEqual([mine]);
      expect(await list("kim", [])).toEqual([]);
    });
  });
}

export function keepsTheContractOfVersions(tool: string, begin: Begin<VersionsStart>) {
  describe(`${tool}, as the code port, which keeps the versions of a repository`, () => {
    it("puts a preview live, and keeps the version before as the first older one", async () => {
      const start = await begin();
      const { versions, live, preview, before } = await readyVersions(start);
      const { repository, another } = start;
      const elsewhere = await start.adapters.code.versions([another]);
      const change = await merge(start, {
        kind: "live",
        repository,
        version: preview.id,
        live: live.id,
      });
      expect(change).toMatchObject({ pressed: { ...pressed, path: "live" }, repository });
      expect(await versionsOf(start)).toEqual({
        belongsTo: versions.belongsTo,
        live: preview,
        previews: versions.previews.filter(({ id }) => id !== preview.id).map(sameContent),
        older: expect.any(Array),
      });
      expect((await versionsOf(start)).older.slice(0, 2)).toEqual([live, before]);
      expect(await start.adapters.code.versions([another])).toEqual(elsewhere);
    });

    it("lists a change of versions only for who asks about its repository", async () => {
      const start = await begin();
      const { live, before } = await readyVersions(start);
      const { repository, another } = start;
      const edit: Edit = { kind: "back", repository, version: before.id, live: live.id };
      const change = await merge(start, edit);
      const list = (repositories: string[]) =>
        start.adapters.code.changes({ ...asked, repositories });
      expect(await list([another, repository])).toContainEqual(change);
      expect((await list([another])).map(({ id }) => id)).not.toContain(change.id);
    });

    it("goes back to an older version, and forward again", async () => {
      const start = await begin();
      const { repository } = start;
      const { versions, live, before } = await readyVersions(start);
      await merge(start, { kind: "back", repository, version: before.id, live: live.id });
      expect(await versionsOf(start)).toEqual({
        belongsTo: versions.belongsTo,
        live: before,
        previews: versions.previews.map(sameContent),
        older: expect.any(Array),
      });
      const { older } = await versionsOf(start);
      expect(older[0]).toEqual(live);
      expect(older.map(({ id }) => id)).not.toContain(before.id);
      await merge(start, { kind: "back", repository, version: live.id, live: before.id });
      expect((await versionsOf(start)).live).toEqual(live);
    });

    it.each([
      ["live", "the preview is another one now", { version: "another" }],
      ["live", "another version went live", { live: "another" }],
      ["back", "the older version is gone", { version: "another" }],
      ["back", "another version went live", { live: "another" }],
    ] as const)("does not go %s when %s", async (kind, _, stale) => {
      const start = await begin();
      const { versions, live, preview, before } = await readyVersions(start);
      const version = kind === "live" ? preview.id : before.id;
      const { repository } = start;
      const edit: Edit = { kind, repository, version, live: live.id, ...stale };
      expect(wasLate(await settled(start, await proposed(start, edit)))).toBe(true);
      expect(await versionsOf(start)).toEqual(versions);
    });

    it("puts nothing live that is not ready", async () => {
      const start = await begin();
      const { live, previews } = await versionsOf(start);
      const { repository } = start;
      const waiting = previews.filter((one) => one.checks !== "passed" || !one.fits);
      expect(waiting).not.toEqual([]);
      for (const { id } of waiting) {
        const edit = { kind: "live", repository, version: id, live: live?.id ?? "" } as const;
        expect(await proposed(start, edit)).toBe("moved");
      }
    });

    it("says to which projects a repository belongs, and moves it for no other", async () => {
      const start = await begin();
      const { repository } = start;
      const { versions, live, preview, before } = await readyVersions(start);
      expect(versions.belongsTo).toEqual({
        projects: expect.arrayContaining([pressed.project]),
        file: expect.stringMatching(/./),
      });
      const { code } = start.adapters;
      const { revision: base } = await code.read();
      for (const [kind, version] of [
        ["live", preview.id],
        ["back", before.id],
      ] as const) {
        const edit: Edit = { kind, repository, version, live: live.id };
        const strange = { ...pressed, project: "meadow" };
        expect(await code.save({ edit, base, pressed: strange })).toBe("refused");
      }
      expect(await versionsOf(start)).toEqual(versions);
    });

    it("does not take a preview for the first version when something is live", async () => {
      const start = await begin();
      const { versions, preview } = await readyVersions(start);
      const edit: Edit = { kind: "live", repository: start.repository, version: preview.id };
      expect(wasLate(await settled(start, await proposed(start, edit)))).toBe(true);
      expect(await versionsOf(start)).toEqual(versions);
    });

    it("gives the versions of the repositories that were asked, and of no other", async () => {
      const { adapters, repository, another } = await begin();
      const asked = async (...repositories: string[]) =>
        [...(await adapters.code.versions(repositories)).keys()].sort();
      expect(await asked(repository, another)).toEqual([repository, another].sort());
      expect(await asked(another)).toEqual([another]);
      expect(await asked("code.example.com/no/where")).toEqual([]);
    });
  });
}

export function keepsTheContractOfChecks(tool: string, begin: Begin<Start>) {
  describe(`${tool}, as the code port, which waits for checks`, () => {
    it("changes nothing while a check runs, nor when it fails", async () => {
      const start = await begin();
      const { code } = start.adapters;
      const before = await code.read();
      const saved = await proposed(start, write("sam"));
      if (typeof saved === "string") throw new Error("It was not saved");
      expect(await code.change(saved.id)).toEqual({ id: saved.id, pressed, state: "checking" });
      expect(await code.read()).toEqual(before);
      const listed = async () => (await code.changes({ ...asked, repositories: [] }))[0];
      expect(await listed()).toEqual(await code.change(saved.id));
      expect(await settled(start, saved, "types")).toEqual({
        id: saved.id,
        pressed,
        state: "stopped",
        because: "check",
        check: "types",
      });
      expect(await listed()).toEqual(await code.change(saved.id));
      expect(await code.read()).toEqual(before);
    });

    it("lets only one of two changes in that wait at the same time", async () => {
      const start = await begin();
      const { code } = start.adapters;
      const { revision } = await code.read();
      const elsewhere: Edit = { kind: "write", documents: kim };
      await onlyTheFirstOf(start, write("sam"), elsewhere, revision);
      expect((await code.read()).documents.has("people/kim.yaml")).toBe(false);
    });
  });
}

export function keepsTheContractOfVersionsThatWait(tool: string, begin: Begin<VersionsStart>) {
  describe(`${tool}, as the code port, which waits for checks of a version`, () => {
    it("lets only one of two versions in that wait at the same time", async () => {
      const start = await begin();
      const { live, preview, before } = await readyVersions(start);
      const { repository } = start;
      const { revision } = await start.adapters.code.read();
      await onlyTheFirstOf(
        start,
        { kind: "live", repository, version: preview.id, live: live.id },
        { kind: "back", repository, version: before.id, live: live.id },
        revision,
      );
      expect((await versionsOf(start)).live).toEqual(preview);
    });
  });
}

type DeliveryCase = [ofFiles: Progress, ofAVersion: Progress];

const deliveryCases: DeliveryCase[] = [
  [{ state: "building" }, { state: "works", at: "2026-12-29T12:03:00Z" }],
  [
    { state: "starting" },
    { state: "failed", while: "building", error: "No code", stillRuns: true },
  ],
  [
    { state: "failed", while: "starting", error: "No answer", stillRuns: false },
    { state: "building" },
  ],
];

export function keepsTheContractOfDelivery(
  tool: string,
  begin: Begin<DeliveryStart>,
  cases = deliveryCases,
) {
  describe(`${tool}, as the delivery port, which follows every change`, () => {
    it.each(cases)("tells how far each merged change is, by its id: %o, %o", async (one, other) => {
      const start = await begin();
      const first = await merge(start, write("sam"));
      const { live, preview } = await readyVersions(start);
      const edit: Edit = {
        kind: "live",
        repository: start.repository,
        version: preview.id,
        live: live.id,
      };
      const second = await merge(start, edit, [versionOf(start.component)]);
      const third = await merge(start, write("kim"));
      await start.deliver(first.id, one);
      await start.deliver(second.id, other);
      await start.deliver(third.id, { state: "starting" });
      expect(await start.adapters.delivery.progress([second, first])).toEqual(
        new Map([
          [first.id, one],
          [second.id, other],
        ]),
      );
    });

    it("answers nothing about nothing", async () => {
      const { delivery } = (await begin()).adapters;
      expect((await delivery.progress([])).size).toBe(0);
    });
  });
}
