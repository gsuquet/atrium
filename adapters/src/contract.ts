import type {
  Adapter,
  Adapters,
  Change,
  Code,
  Edit,
  Port,
  Pressed,
  Version,
  Versions,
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

export const pressed: Pressed = {
  path: "project",
  answers: { name: "garden", use: ["one", "two"] },
  by: "sam",
  at: "2026-12-29T12:00:00Z",
  project: "garden",
  summary: "Start a project called garden",
  steps: ["Its space is prepared", "garden is ready"],
  done: { title: "garden is ready", rows: [{ name: "Runs", value: "At home" }] },
  stays: "Nothing else changed",
  undo: { text: "Retire it", path: "retire", answers: { what: "project:garden" } },
};

const garden = "projects/garden/project.yaml";
const write = (owner: string): Edit => ({
  kind: "write",
  documents: { [garden]: { owner, members: {}, privacy: "private", runs: "home" } },
});

interface Start {
  adapters: Pick<Adapters, "code" | "delivery">;
  repository: string;
}

async function changeOf(code: Code, saved: Awaited<ReturnType<Code["save"]>>): Promise<Change> {
  if (saved === "moved") throw new Error("The change was not saved");
  let change = await code.change(saved.id);
  for (let look = 0; change?.state === "checking" && look < 100; look += 1) {
    change = await code.change(saved.id);
  }
  if (!change) throw new Error("The change is lost");
  return change;
}

async function versionsIn(code: Code, repository: string) {
  const versions = (await code.versions([repository])).get(repository);
  const live = versions?.live;
  const preview = versions?.previews.find(
    ({ works, checks, fits }) => works && checks === "passed" && fits,
  );
  const [before] = versions?.older ?? [];
  if (!versions || !live || !preview || !before) {
    throw new Error(
      "The contract starts with a live version, an older one and a preview that is ready",
    );
  }
  return { versions, live, preview, before };
}

const revisions = (versions: readonly Version[]) => versions.map(({ revision }) => revision);

export function keepsTheContractOfCode(tool: string, start: () => Start | Promise<Start>) {
  describe(`${tool}, as the code port, which keeps every change`, () => {
    it("merges a change, with what was pressed, and gives its documents at a new revision", async () => {
      const { code } = (await start()).adapters;
      const { revision: base, documents: before } = await code.read();
      const change = await changeOf(code, await code.save({ edit: write("sam"), base, pressed }));
      expect(change).toMatchObject({ state: "merged", pressed });

      const { revision, documents } = await code.read();
      expect(revision).not.toBe(base);
      expect(documents.get(garden)).toEqual({
        owner: "sam",
        members: {},
        privacy: "private",
        runs: "home",
      });
      expect(documents.size).toBe(before.size + 1);
      expect(before.has(garden)).toBe(false);
    });

    it("lets only the first of two changes made from the same revision in", async () => {
      const { code } = (await start()).adapters;
      const { revision: base } = await code.read();
      await changeOf(code, await code.save({ edit: write("sam"), base, pressed }));
      const second = await code.save({ edit: write("lea"), base, pressed });
      if (second !== "moved") {
        expect(await changeOf(code, second)).toMatchObject({ state: "stopped", because: "moved" });
      }
      expect((await code.read()).documents.get(garden)).toMatchObject({ owner: "sam" });
    });

    it("lists the changes, the last one first, and does not know another", async () => {
      const { code } = (await start()).adapters;
      const ids: string[] = [];
      for (const owner of ["sam", "lea"]) {
        const { revision: base } = await code.read();
        ids.unshift(
          (await changeOf(code, await code.save({ edit: write(owner), base, pressed }))).id,
        );
      }
      expect((await code.changes()).slice(0, 2).map(({ id }) => id)).toEqual(ids);
      expect(await code.change("a change that never was")).toBeUndefined();
    });

    it("puts a preview live, and keeps the version before as the first older one", async () => {
      const { adapters, repository } = await start();
      const { code } = adapters;
      const { live, preview } = await versionsIn(code, repository);
      const { revision: base } = await code.read();
      const edit: Edit = {
        kind: "live",
        repository,
        preview: preview.name,
        revision: preview.revision,
        live: live.revision,
      };
      expect((await changeOf(code, await code.save({ edit, base, pressed }))).state).toBe("merged");

      const after = (await code.versions([repository])).get(repository);
      expect(after?.live?.name).toBe(preview.name);
      expect(after?.older[0]).toEqual(live);
      expect(after?.previews.map(({ name }) => name)).not.toContain(preview.name);
    });

    it.each([
      ["the preview changed since it was looked at", { revision: "another" }],
      ["another version went live", { live: "another" }],
    ])("puts nothing live when %s", async (_, stale) => {
      const { adapters, repository } = await start();
      const { code } = adapters;
      const { versions, live, preview } = await versionsIn(code, repository);
      const { revision: base } = await code.read();
      const edit: Edit = {
        kind: "live",
        repository,
        preview: preview.name,
        revision: preview.revision,
        live: live.revision,
        ...stale,
      };
      const saved = await code.save({ edit, base, pressed });
      if (saved !== "moved") {
        expect(await changeOf(code, saved)).toMatchObject({ state: "stopped", because: "moved" });
      }
      expect((await code.versions([repository])).get(repository)).toEqual(versions);
    });

    it("goes back to an older version, and forward again", async () => {
      const { adapters, repository } = await start();
      const { code } = adapters;
      const { live, before } = await versionsIn(code, repository);
      const goTo = async (to: Version, from: Version): Promise<Versions | undefined> => {
        const { revision: base } = await code.read();
        const edit: Edit = { kind: "back", repository, revision: to.revision, live: from.revision };
        expect((await changeOf(code, await code.save({ edit, base, pressed }))).state).toBe(
          "merged",
        );
        return (await code.versions([repository])).get(repository);
      };

      const gone = await goTo(before, live);
      expect(gone?.live).toEqual(before);
      expect(gone?.older[0]).toEqual(live);
      expect(revisions(gone?.older ?? [])).not.toContain(before.revision);
      expect((await goTo(live, before))?.live).toEqual(live);
    });

    it("knows no version of a repository that it cannot find", async () => {
      const { code } = (await start()).adapters;
      expect((await code.versions(["code.example.com/no/where"])).size).toBe(0);
    });
  });
}

export function keepsTheContractOfDelivery(tool: string, start: () => Start | Promise<Start>) {
  describe(`${tool}, as the delivery port, which follows every change`, () => {
    it("tells how far a merged change is, by its id", async () => {
      const { code, delivery } = (await start()).adapters;
      const { revision: base } = await code.read();
      const change = await changeOf(code, await code.save({ edit: write("sam"), base, pressed }));
      const progress = (await delivery.progress([change])).get(change.id);
      expect(["building", "starting", "works", "failed", undefined]).toContain(progress?.state);
    });

    it("answers nothing about nothing", async () => {
      const { delivery } = (await start()).adapters;
      expect((await delivery.progress([])).size).toBe(0);
    });
  });
}
