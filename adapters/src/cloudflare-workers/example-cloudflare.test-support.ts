type Outcome = "success" | "fail" | "skipped" | "cancelled" | "terminated";

interface Build {
  build_uuid: string;
  created_on: string;
  stopped_on: string | null;
  status: "queued" | "initializing" | "running" | "stopped";
  build_outcome: Outcome | null;
  build_trigger_metadata: { branch: string; commit_hash: string };
}

interface Version {
  id: string;
  number: number;
  metadata: { created_on: string };
  annotations: Record<string, string>;
}

interface Deployment {
  id: string;
  created_on: string;
  strategy: "percentage";
  versions: { version_id: string; percentage: number }[];
}

interface Worker {
  tag: string;
  isBuilt: boolean;
  builds: Build[];
  versions: Version[];
  deployments: Deployment[];
}

export const account = "0123456789abcdef0123456789abcdef";
export const token = "key-that-reads";

const idOf = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

export function exampleCloudflare(start = "2026-12-29T12:00:00.000Z") {
  const workers = new Map<string, Worker>();
  const asked: string[] = [];
  const failing = new Set<string>();
  let clock = Date.parse(start);
  let made = 0;

  const now = () => {
    clock += 1000;
    return new Date(clock).toISOString();
  };
  const nextId = () => {
    made += 1;
    return idOf(made);
  };
  const workerCalled = (name: string) => {
    const found = workers.get(name);
    if (!found) throw new Error(`No Worker is called ${name}`);
    return found;
  };

  function add(name: string, { isBuilt = true } = {}) {
    made += 1;
    const tag = String(made).padStart(32, "a");
    workers.set(name, { tag, isBuilt, builds: [], versions: [], deployments: [] });
  }

  function upload(name: string, annotations: Record<string, string> = {}): string {
    const { versions } = workerCalled(name);
    const id = nextId();
    const metadata = { created_on: now() };
    versions.unshift({ id, number: versions.length + 1, metadata, annotations });
    return id;
  }

  function deploy(name: string, id: string, percentage = 100, at = now()) {
    const { deployments } = workerCalled(name);
    const before = deployments[0]?.versions[0]?.version_id;
    const rest =
      percentage < 100 && before ? [{ version_id: before, percentage: 100 - percentage }] : [];
    const versions = [{ version_id: id, percentage }, ...rest];
    deployments.unshift({ id: nextId(), created_on: at, strategy: "percentage", versions });
  }

  function build(
    name: string,
    commit: string,
    status: Build["status"] | Outcome | "unknown",
    at = now(),
    branch = "main",
  ) {
    const states = ["queued", "initializing", "running", "stopped"] as const;
    const isOn = states.some((one) => one === status);
    workerCalled(name).builds.unshift({
      build_uuid: nextId(),
      created_on: now(),
      stopped_on: isOn ? null : at,
      status: isOn ? (status as Build["status"]) : "stopped",
      build_outcome: isOn || status === "unknown" ? null : (status as Outcome),
      build_trigger_metadata: { branch, commit_hash: commit },
    });
  }

  const page = <T>(all: readonly T[], url: URL) =>
    all.slice(0, Number(url.searchParams.get("per_page") ?? 10));

  function resultOf(path: string, url: URL): unknown {
    if (path === "workers/scripts") {
      return [...workers].map(([id, { tag }]) => ({ id, tag, created_on: start }));
    }
    const [, name, list] = /^workers\/scripts\/([^/]+)\/(deployments|versions)$/.exec(path) ?? [];
    const worker = name === undefined ? undefined : workers.get(decodeURIComponent(name));
    if (list === "deployments") return worker && { deployments: page(worker.deployments, url) };
    if (list === "versions") return worker && { items: page(worker.versions, url) };
    const [, tag] = /^builds\/workers\/([^/]+)\/builds$/.exec(path) ?? [];
    const built = [...workers.values()].find((one) => one.tag === tag && one.isBuilt);
    return built && page(built.builds, url);
  }

  async function fetch(address: string, init: RequestInit = {}): Promise<Response> {
    const url = new URL(address);
    const root = `/client/v4/accounts/${account}/`;
    const path = url.pathname.slice(root.length);
    asked.push(path);
    if ((init.method ?? "GET") !== "GET") throw new Error(`Atrium only reads: ${init.method}`);
    const stop = (status: number, message: string) =>
      Response.json({ success: false, errors: [{ message }], result: null }, { status });
    if (url.origin !== "https://api.cloudflare.com" || !url.pathname.startsWith(root)) {
      return stop(404, "Not found");
    }
    if (new Headers(init.headers).get("Authorization") !== `Bearer ${token}`) {
      return stop(403, "Authentication error");
    }
    if ([...failing].some((part) => path.includes(part))) return stop(500, "Internal error");
    const result = resultOf(path, url);
    return result === undefined
      ? stop(404, "This Worker does not exist")
      : Response.json({ success: true, errors: [], messages: [], result });
  }

  return {
    fetch,
    asked,
    add,
    now,
    build,
    upload,
    deploy,
    breakAt: (part: string) => failing.add(part),
  };
}
