import { componentsServed, type Delivery, type MergedChange, type Progress } from "@atrium/core";
import { type Ask, type Connection, connectTo } from "./client.ts";

type Reports = (revisions: readonly string[]) => Promise<ReadonlyMap<string, Progress>>;

export interface Setting extends Connection {
  files: Reports;
}

interface Script {
  id: string;
  tag: string;
}

interface Build {
  created_on: string;
  modified_on?: string | null;
  stopped_on?: string | null;
  status: string;
  build_outcome?: string | null;
  build_trigger_metadata?: { commit_hash?: string } | null;
}

interface Version {
  id: string;
  annotations?: Record<string, string>;
}

interface Deployment {
  created_on: string;
  versions: { version_id: string; percentage: number }[];
}

const mostWorkers = 10;
const last = "per_page=100";

const failed = (error: string, stillRuns: boolean): Progress => ({
  state: "failed",
  while: "building",
  error,
  stillRuns,
});

function together(parts: readonly (Progress | undefined)[]): Progress | undefined {
  const [first] = parts;
  if (!first || parts.includes(undefined)) return undefined;
  for (const state of ["failed", "building", "starting"]) {
    const found = parts.find((part) => part?.state === state);
    if (found) return found;
  }
  return parts.reduce((latest, part) =>
    latest?.state === "works" && part?.state === "works" && part.at > latest.at ? part : latest,
  );
}

const newestFirst = (one: Build, other: Build) => (one.created_on < other.created_on ? 1 : -1);

function createWorker(ask: Ask, { id, tag }: Script) {
  const script = `workers/scripts/${encodeURIComponent(id)}`;
  let builds: Promise<Build[]> | undefined;
  let versions: Promise<Version[]> | undefined;
  let deployments: Promise<Deployment[]> | undefined;

  const readBuilds = () => {
    builds ??= ask<Build[]>(
      "builds",
      `builds/workers/${encodeURIComponent(tag)}/builds?${last}`,
    ).then((found = []) => found.toSorted(newestFirst));
    return builds;
  };
  const readVersions = () => {
    versions ??= ask<{ items: Version[] }>("versions", `${script}/versions?${last}`).then(
      (found) => found?.items ?? [],
    );
    return versions;
  };
  const readDeployments = () => {
    deployments ??= ask<{ deployments: Deployment[] }>(
      "deployments",
      `${script}/deployments?${last}`,
    ).then((found) => found?.deployments ?? []);
    return deployments;
  };

  async function ofBuild(build: Build): Promise<Progress | undefined> {
    if (build.status !== "stopped") return { state: "building" };
    const { build_outcome: outcome, stopped_on, modified_on, created_on } = build;
    if (outcome === "success")
      return { state: "works", at: stopped_on ?? modified_on ?? created_on };
    if (outcome === "skipped") return undefined;
    const why =
      outcome === "fail"
        ? `Cloudflare could not build ${id}`
        : `The build of ${id} was stopped on Cloudflare`;
    return failed(why, (await readDeployments()).length > 0);
  }

  async function ofTag(revision: string): Promise<Progress | undefined> {
    const tagged = (await readVersions())
      .filter(({ annotations }) => annotations?.["workers/tag"] === revision)
      .map((version) => version.id);
    if (tagged.length === 0) return undefined;
    const served = (await readDeployments())
      .filter((deployment) =>
        deployment.versions.some(
          ({ version_id, percentage }) => percentage === 100 && tagged.includes(version_id),
        ),
      )
      .map(({ created_on }) => created_on)
      .sort();
    return served[0] === undefined ? { state: "starting" } : { state: "works", at: served[0] };
  }

  return async (revision: string): Promise<Progress | undefined> => {
    const [builds] = await Promise.allSettled([readBuilds()]);
    const build =
      builds.status === "fulfilled"
        ? builds.value.find(({ build_trigger_metadata: of }) => of?.commit_hash === revision)
        : undefined;
    const found = await (build ? ofBuild(build) : ofTag(revision));
    if (!found && builds.status === "rejected") throw builds.reason;
    return found;
  };
}

type Told = [id: string, progress: Progress];

const toldOf = ({ id }: MergedChange, progress: Progress | undefined): Told[] =>
  progress ? [[id, progress]] : [];

async function answersOf(asked: readonly Promise<Told[]>[]): Promise<Told[]> {
  const answers = await Promise.allSettled(asked);
  const [fault] = answers.flatMap((one) => (one.status === "rejected" ? [one.reason] : []));
  if (fault && answers.every(({ status }) => status === "rejected")) throw fault;
  return answers.flatMap((one) => (one.status === "fulfilled" ? one.value : []));
}

async function versionsProgress(ask: Ask, changes: readonly MergedChange[]): Promise<Told[]> {
  const served = ({ pressed }: MergedChange) => componentsServed(pressed.things);
  const names = [...new Set(changes.flatMap(served))].slice(0, mostWorkers);
  if (names.length === 0) return [];
  const scripts = (await ask<Script[]>("workers", "workers/scripts")) ?? [];
  const workers = new Map(
    scripts.filter(({ id }) => names.includes(id)).map((one) => [one.id, createWorker(ask, one)]),
  );
  return answersOf(
    changes.map(async (change) => {
      const parts = served(change).map((name) => workers.get(name)?.(change.revision));
      return toldOf(change, together(await Promise.all(parts)));
    }),
  );
}

async function filesProgress(files: Reports, changes: readonly MergedChange[]): Promise<Told[]> {
  const reports = await files(changes.map(({ revision }) => revision));
  return changes.flatMap((change) => toldOf(change, reports.get(change.revision)));
}

export function createCloudflareWorkers({ files, ...connection }: Setting): Delivery {
  const ask = connectTo(connection);
  return {
    tool: "Cloudflare",
    async works() {
      await ask("workers", "workers/scripts");
      return true;
    },
    async progress(changes) {
      const versions = changes.filter(({ repository }) => repository !== undefined);
      const others = changes.filter(({ repository }) => repository === undefined);
      return new Map(
        await answersOf([
          ...(others.length > 0 ? [filesProgress(files, others)] : []),
          ...(versions.length > 0 ? [versionsProgress(ask, versions)] : []),
        ]),
      );
    },
  };
}
