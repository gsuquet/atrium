import { componentsServed, type Delivery, type MergedChange, type Progress } from "@atrium/core";
import { type Ask, type Connection, connectTo, listOf } from "./client.ts";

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
  build_trigger_metadata?: { branch?: string; commit_hash?: string } | null;
}

interface Version {
  id: string;
  metadata: { created_on: string };
  annotations?: Record<string, string>;
}

interface Deployment {
  created_on: string;
  versions: { version_id: string; percentage: number }[];
}

const mostWorkers = 5;
const last = "per_page=25";

const productionBranch = "main";
const clocksDiffer = 60_000;

type Failed = Extract<Progress, { state: "failed" }>;

const failed = (error: string, stillRuns: boolean): Failed => ({
  state: "failed",
  while: "building",
  error,
  stillRuns,
});

const isSince = (time: string, at: string) => Date.parse(time) >= Date.parse(at) - clocksDiffer;

function together(parts: readonly (Progress | undefined)[]): Progress | undefined {
  const known = parts.filter((part) => part !== undefined);
  const [first] = known;
  if (!first || known.length < parts.length) return undefined;
  const failures = known.filter((part) => part.state === "failed");
  if (failures[0]) {
    const stillRuns =
      failures.every((part) => part.stillRuns) && known.every(({ state }) => state !== "works");
    return { ...failures[0], stillRuns };
  }
  const moving = ["building", "starting"].flatMap((state) =>
    known.filter((part) => part.state === state),
  );
  if (moving[0]) return moving[0];
  return known.reduce((latest, part) =>
    latest.state === "works" && part.state === "works" && part.at > latest.at ? part : latest,
  );
}

const kept = <Found>(read: () => Promise<Found>) => {
  let found: Promise<Found> | undefined;
  return () => {
    found ??= read();
    return found;
  };
};

function createWorker(ask: Ask, { id, tag }: Script) {
  const script = `workers/scripts/${encodeURIComponent(id)}`;
  const readBuilds = kept(async () => {
    const path = `builds/workers/${encodeURIComponent(tag)}/builds?${last}`;
    const builds = (await ask("builds", path, listOf<Build>)) ?? [];
    return builds.filter(({ build_trigger_metadata: of }) => of?.branch === productionBranch);
  });
  const readVersions = kept(
    async () =>
      (await ask("versions", `${script}/versions?${last}`, (found) =>
        listOf<Version>((found as { items?: unknown } | null)?.items),
      )) ?? [],
  );
  const readDeployments = kept(
    async () =>
      (await ask("deployments", `${script}/deployments?${last}`, (found) =>
        listOf<Deployment>((found as { deployments?: unknown } | null)?.deployments),
      )) ?? [],
  );

  async function ofBuilds(builds: readonly Build[]): Promise<Progress | undefined> {
    const endedIn = (...outcomes: string[]) =>
      builds.filter(({ build_outcome: outcome }) => outcomes.includes(outcome ?? ""));
    const [at] = endedIn("success")
      .map(({ stopped_on, modified_on, created_on }) => stopped_on ?? modified_on ?? created_on)
      .sort();
    if (at !== undefined) return { state: "works", at };
    if (builds.some(({ status }) => status !== "stopped")) return { state: "building" };
    const didFail = endedIn("fail").length > 0;
    if (!didFail && endedIn("cancelled", "terminated").length === 0) return undefined;
    const why = didFail
      ? `Cloudflare could not build ${id}`
      : `The build of ${id} was stopped on Cloudflare`;
    return failed(why, (await readDeployments()).length > 0);
  }

  async function ofTag({ revision, at }: MergedChange): Promise<Progress | undefined> {
    const tagged = (await readVersions()).filter(
      ({ annotations }) => annotations?.["workers/tag"] === revision,
    );
    if (tagged.length === 0) return undefined;
    const deployments = await readDeployments();
    const serves = ({ versions }: Deployment, least: number) =>
      versions.some(
        ({ version_id, percentage }) =>
          percentage >= least && tagged.some((version) => version.id === version_id),
      );
    const [since] = deployments
      .filter((one) => serves(one, 100) && isSince(one.created_on, at))
      .map(({ created_on }) => created_on)
      .sort();
    if (since !== undefined) return { state: "works", at: since };
    const [now] = deployments;
    const isNext =
      !now ||
      serves(now, 0) ||
      tagged.some(({ metadata }) => Date.parse(metadata.created_on) > Date.parse(now.created_on));
    return isNext ? { state: "starting" } : undefined;
  }

  return {
    async versionProgress(change: MergedChange): Promise<Progress | undefined> {
      const [builds] = await Promise.allSettled([readBuilds()]);
      const own =
        builds.status === "fulfilled"
          ? builds.value.filter(
              ({ build_trigger_metadata: of, created_on }) =>
                of?.commit_hash === change.revision && isSince(created_on, change.at),
            )
          : [];
      const built = await ofBuilds(own);
      if (built?.state === "works" || built?.state === "building") return built;
      const tagged = await ofTag(change).catch((error: unknown) => {
        if (built) return undefined;
        throw error;
      });
      const found = tagged?.state === "works" ? tagged : (built ?? tagged);
      if (!found && builds.status === "rejected") throw builds.reason;
      return found;
    },
    async firstProgress(): Promise<Progress | undefined> {
      const [first] = (await readDeployments()).map(({ created_on }) => created_on).sort();
      if (first !== undefined) return { state: "works", at: first };
      const [builds] = await Promise.allSettled([readBuilds()]);
      const found = builds.status === "fulfilled" ? await ofBuilds(builds.value) : undefined;
      return found?.state === "works" ? { state: "starting" } : (found ?? { state: "starting" });
    },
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

const served = ({ pressed }: MergedChange) => componentsServed(pressed.things);
const startsComponents = ({ pressed }: MergedChange) =>
  ["component", "bring"].includes(pressed.path) && componentsServed(pressed.things).length > 0;

function workersOf(ask: Ask, changes: readonly MergedChange[]) {
  const read = kept(async () => {
    const scripts = (await ask("workers", "workers/scripts", listOf<Script>)) ?? [];
    const known = new Map(scripts.map((one) => [one.id, one]));
    const found = [...new Set(changes.flatMap(served))].flatMap((name) => known.get(name) ?? []);
    return new Map(found.slice(0, mostWorkers).map((one) => [one.id, createWorker(ask, one)]));
  });
  return async (change: MergedChange) => {
    if (served(change).length === 0) return [];
    const workers = await read();
    return served(change).map((name) => workers.get(name));
  };
}

type WorkersOf = ReturnType<typeof workersOf>;

const versionsProgress = (find: WorkersOf, changes: readonly MergedChange[]): Promise<Told[]> =>
  answersOf(
    changes.map(async (change) => {
      const parts = (await find(change)).map((worker) => worker?.versionProgress(change));
      return toldOf(change, together(await Promise.all(parts)));
    }),
  );

async function filesProgress(
  find: WorkersOf,
  files: Reports,
  changes: readonly MergedChange[],
): Promise<Told[]> {
  const reports = await files(changes.map(({ revision }) => revision));
  return answersOf(
    changes.map(async (change) => {
      const applied = reports.get(change.revision);
      if (applied?.state !== "works" || !startsComponents(change)) return toldOf(change, applied);
      const parts = (await find(change)).map((worker) => worker?.firstProgress());
      return toldOf(change, together([applied, ...(await Promise.all(parts))]));
    }),
  );
}

export function createCloudflareWorkers({ files, ...connection }: Setting): Delivery {
  const ask = connectTo(connection);
  return {
    tool: "Cloudflare",
    async works() {
      const found = await ask("workers", "workers/scripts", listOf<Script>);
      if (found) return true;
      const fault = "Cloudflare does not know this account";
      connection.tell?.({ doing: "workers", milliseconds: 0, fault });
      return false;
    },
    async progress(changes) {
      const versions = changes.filter(({ repository }) => repository !== undefined);
      const others = changes.filter(({ repository }) => repository === undefined);
      const find = workersOf(
        ask,
        changes.filter((change) => change.repository !== undefined || startsComponents(change)),
      );
      return new Map(
        await answersOf([
          ...(others.length > 0 ? [filesProgress(find, files, others)] : []),
          ...(versions.length > 0 ? [versionsProgress(find, versions)] : []),
        ]),
      );
    },
  };
}
