import { Cloudflare } from "cloudflare";

type Worker = Cloudflare.Workers.Beta.Worker;
type Domain = Cloudflare.Workers.DomainListResponse;
type Database = Awaited<ReturnType<Cloudflare["d1"]["database"]["list"]>>["result"][number];
type App = Partial<Cloudflare.ZeroTrust.Access.ApplicationListResponse.SelfHostedApplication>;
type Policy = Cloudflare.ZeroTrust.Access.PolicyListResponse;
type Tags = { id: string; type: string; name: string; tags: Record<string, string> };
type Json = Record<string, unknown>;

export const account = "0123456789abcdef0123456789abcdef";
export const token = "a-key-that-nobody-may-see";
const base = "https://api.cloudflare.com/client/v4";
const page = 2;

export interface Start {
  workers?: { name: string; project?: string; started?: string; hasCode?: boolean }[];
  databases?: { name: string; project?: string; started?: string }[];
  buckets?: { name: string; project?: string }[];
  domains?: { address: string; worker: string; off?: boolean }[];
  apps?: {
    name: string;
    project?: string;
    started?: string;
    worker?: string;
    others?: string[];
    previews?: boolean;
    domain?: string;
    alsoOpens?: string;
    rules: string[];
  }[];
  policies?: { name: string; decision: "allow" | "bypass" }[];
  zones?: string[];
  routes?: { pattern: string; script: string }[];
  records?: { name: string; type: "A" | "CNAME" | "TXT" }[];
  refuses?: string;
}

const usual = [
  { name: "Atrium: internet", decision: "bypass" },
  { name: "Atrium: platform", decision: "allow" },
  { name: "Atrium: sign-in", decision: "allow" },
] as const;

class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class ExampleCloudflare {
  readonly changes: string[] = [];
  readonly asked: string[] = [];
  readonly workers: Worker[] = [];
  readonly databases: Database[] = [];
  readonly buckets: { name: string }[] = [];
  readonly queues: { queue_id: string; queue_name: string }[] = [];
  readonly caches: { id: string; title: string }[] = [];
  readonly domains: Domain[] = [];
  readonly apps: App[] = [];
  readonly policies: Policy[];
  readonly tags: Tags[] = [];
  refuses: string | undefined;
  watch: (() => void) | undefined;
  private readonly start: Start;
  private last = 0;

  constructor(start: Start = {}) {
    this.start = start;
    this.refuses = start.refuses;
    this.policies = (start.policies ?? usual).map((policy) => ({ ...policy, id: this.id() }));
    for (const { name, project, started, hasCode = true } of start.workers ?? []) {
      const { id } = this.makeWorker({ name });
      if (hasCode) this.deploy(name);
      this.mark("worker", id, name, project, started);
    }
    for (const { name, project, started } of start.databases ?? []) {
      this.mark("d1_database", this.makeDatabase({ name }).uuid ?? "", name, project, started);
    }
    for (const { name, project } of start.buckets ?? []) {
      this.buckets.push({ name });
      this.mark("r2_bucket", name, name, project);
    }
    for (const { address, worker, off } of start.domains ?? []) {
      this.attach({ hostname: address, service: worker, zone_id: "1", enabled: !off });
    }
    for (const one of start.apps ?? []) {
      const { name, project, worker, others = [], previews, domain, alsoOpens, rules } = one;
      const idOf = (called?: string) => this.workers.find((its) => its.name === called)?.id;
      const worker_id = idOf(worker);
      const ids = others.flatMap((other) => idOf(other) ?? []);
      const app = this.makeApp({
        type: "self_hosted",
        name,
        ...(domain === undefined ? {} : { domain }),
        ...(worker_id === undefined
          ? {}
          : {
              destinations: [
                {
                  type: (previews ? "preview_worker" : "worker") as "worker",
                  worker_id,
                  ...(alsoOpens === undefined
                    ? {}
                    : { overrides: [{ behavior: "public" as const, path_pattern: alsoOpens }] }),
                },
                ...ids.map((id) => ({ type: "worker" as const, worker_id: id })),
              ],
            }),
        policies: rules.map((rule) => ({ id: this.policy(rule) })),
      });
      this.mark("access_application", app.id ?? "", name, project, one.started);
    }
  }

  client(): Cloudflare {
    return new Cloudflare({
      apiToken: token,
      apiKey: null,
      apiEmail: null,
      userServiceKey: null,
      baseURL: base,
      maxRetries: 0,
      logLevel: "off",
      fetch: async (url, init) => this.answer(new Request(url as string, init)),
    });
  }

  deploy(name: string) {
    const worker = this.workers.find((one) => one.name === name);
    if (!worker) throw new Error(`No Worker is called ${name}`);
    worker.deployed_on = "2026-12-29T10:00:00Z";
  }

  whoOpens(address: string): string[] {
    const worker = this.leadsTo(address);
    if (!worker) return ["nobody"];
    const own = this.apps.find((app) => app.domain === address);
    return own ? this.rulesOf(own) : this.whoReaches(worker);
  }

  leadsTo(address: string): string | undefined {
    const route = this.start.routes?.find(({ pattern }) => pattern === `${address}/*`);
    const domain = this.domains.find(({ hostname, enabled }) => hostname === address && enabled);
    return route?.script ?? domain?.service;
  }

  whoReaches(name: string): string[] {
    const worker = this.workers.find((one) => one.name === name);
    const app = this.apps.find((one) =>
      one.destinations?.some((to) => to.type === "worker" && to.worker_id === worker?.id),
    );
    return app ? this.rulesOf(app) : ["everyone"];
  }

  projectOf(name: string): string | undefined {
    return this.tags.find((one) => one.name === name)?.tags["atrium-project"];
  }

  startedOf(name: string): string | undefined {
    return this.tags.find((one) => one.name === name)?.tags["atrium-started"];
  }

  private rulesOf({ policies = [] }: App): string[] {
    const names = policies.map(({ id }) => this.policies.find((one) => one.id === id)?.name ?? "");
    return names.length > 0 ? names : ["nobody"];
  }

  private id(): string {
    this.last += 1;
    return String(this.last).padStart(32, "0");
  }

  private policy(name: string): string {
    const found = this.policies.find((one) => one.name === name)?.id;
    if (!found) throw new Error(`No policy is called ${name}`);
    return found;
  }

  private mark(type: string, id: string, name: string, project?: string, started?: string) {
    if (project !== undefined) {
      const tags: Record<string, string> = { "atrium-project": project };
      if (started !== undefined) tags["atrium-started"] = started;
      this.tags.push({ type, id, name, tags });
    }
  }

  private makeWorker(asked: Pick<Worker, "name"> & Partial<Worker>): Worker {
    if (this.workers.some(({ name }) => name === asked.name)) throw new Refused(409, "Exists");
    const subdomain = {
      ...asked.subdomain,
      url: `https://${asked.name}.me.workers.dev`,
      preview_url_suffix: `-${asked.name}.me.workers.dev`,
    };
    const worker = { ...asked, id: this.id(), subdomain, deployed_on: null } as Worker;
    this.workers.push(worker);
    return worker;
  }

  private makeDatabase({ name }: { name: string }): Database {
    const database = { uuid: this.id(), name };
    this.databases.push(database);
    return database;
  }

  private attach(asked: Partial<Domain> & { override_existing_origin?: boolean }): Domain {
    const { hostname = "", service = "", zone_id, enabled = true } = asked;
    const zone = (this.start.zones ?? ["example.com"])[Number(zone_id) - 1];
    if (!zone || !`.${hostname}`.endsWith(`.${zone}`)) throw new Refused(400, "Wrong zone");
    if (!this.workers.some(({ name }) => name === service)) throw new Refused(404, "No Worker");
    const found = this.domains.find((one) => one.hostname === hostname);
    if (found && found.service !== service && !asked.override_existing_origin) {
      throw new Refused(409, "Hostname is in use");
    }
    if (found) return Object.assign(found, { service, enabled });
    const domain = { id: this.id(), hostname, service, enabled } as Domain;
    this.domains.push(domain);
    return domain;
  }

  private checkApp(app: App, id?: string): App {
    if (app.type !== "self_hosted") throw new Refused(400, "Unknown type");
    if (!app.domain && !app.destinations?.length) throw new Refused(400, "No destination");
    if (app.policies?.some((one) => !this.policies.some((policy) => policy.id === one.id))) {
      throw new Refused(400, "Unknown policy");
    }
    if (app.domain && this.apps.some((one) => one.domain === app.domain && one.id !== id)) {
      throw new Refused(409, "Domain is in use");
    }
    return app;
  }

  private makeApp(asked: App): App {
    const app = { ...this.checkApp(asked), id: this.id() };
    this.apps.push(app);
    return app;
  }

  private setTags({ resource_id, resource_type, tags }: Json) {
    const id = String(resource_id);
    const known: Record<string, { id: string; name: string }[]> = {
      worker: this.workers,
      d1_database: this.databases.map(({ uuid = "", name = "" }) => ({ id: uuid, name })),
      r2_bucket: this.buckets.map(({ name }) => ({ id: name, name })),
      queue: this.queues.map(({ queue_id, queue_name }) => ({ id: queue_id, name: queue_name })),
      kv_namespace: this.caches.map(({ id: cache, title }) => ({ id: cache, name: title })),
      access_application: this.apps.map((app) => ({ id: app.id ?? "", name: app.name ?? "" })),
    };
    const found = known[String(resource_type)]?.find((one) => one.id === id);
    if (!found) throw new Refused(404, "Nothing to tag");
    const made = { ...found, type: String(resource_type), tags: tags as Record<string, string> };
    this.tags.push({ id, name: found.name, type: made.type, tags: made.tags });
    return made;
  }

  private remove<Item>(items: Item[], isIt: (item: Item) => boolean) {
    const index = items.findIndex(isIt);
    if (index < 0) throw new Refused(404, "Not found");
    items.splice(index, 1);
    return {};
  }

  private read(path: string, query: URLSearchParams): Json {
    const paged = (items: readonly unknown[]) => {
      const first = (Number(query.get("page") ?? 1) - 1) * page;
      return { result: items.slice(first, first + page) };
    };
    const zone = /^\/zones\/(\w+)\/(dns_records|workers\/routes)$/.exec(path);
    if (zone) {
      const name = this.start.zones?.[Number(zone[1]) - 1] ?? "example.com";
      if (zone[2] === "workers/routes") return { result: this.start.routes ?? [] };
      const wanted = query.get("name.exact") ?? query.get("name[exact]");
      if (!wanted?.endsWith(name)) throw new Refused(400, "No name");
      return paged((this.start.records ?? []).filter((one) => one.name === wanted));
    }
    switch (path) {
      case "/zones":
        return paged(
          (this.start.zones ?? ["example.com"]).map((name, index) => ({
            id: `${index + 1}`,
            name,
          })),
        );
      case "/workers/workers":
        return paged(this.workers);
      case "/workers/domains":
        return { result: this.domains };
      case "/d1/database":
        return paged(this.databases);
      case "/r2/buckets": {
        const after = query.get("start_after") ?? "";
        const names = this.buckets.map(({ name }) => name).sort();
        const next = names.filter((name) => name > after).slice(0, page);
        return { result: { buckets: next.map((name) => ({ name })) } };
      }
      case "/queues":
        return paged(this.queues);
      case "/storage/kv/namespaces":
        return paged(this.caches);
      case "/access/apps":
        return paged(this.apps);
      case "/access/policies":
        return paged(this.policies);
      case "/tags/resources": {
        const first = Number(query.get("cursor") ?? 0);
        const next = first + page;
        const cursor = next < this.tags.length ? String(next) : null;
        const result = this.tags.slice(first, next);
        return { result, result_info: { count: result.length, cursor } };
      }
      default:
        throw new Refused(404, `Nothing is at ${path}`);
    }
  }

  private change(method: string, path: string, body: Json): unknown {
    const [, id = ""] = /\/([^/]+)$/.exec(path) ?? [];
    switch (`${method} ${path.startsWith("/access/apps/") ? "/access/apps/:id" : path}`) {
      case "POST /workers/workers":
        return this.makeWorker(body as { name: string });
      case "POST /d1/database":
        return this.makeDatabase(body as { name: string });
      case "POST /r2/buckets":
        this.buckets.push({ name: String(body.name) });
        return { name: body.name };
      case "POST /queues":
        this.queues.push({ queue_id: this.id(), queue_name: String(body.queue_name) });
        return this.queues.at(-1);
      case "POST /storage/kv/namespaces":
        this.caches.push({ id: this.id(), title: String(body.title) });
        return this.caches.at(-1);
      case "POST /access/apps":
        return this.makeApp(body as App);
      case "PUT /access/apps/:id": {
        const index = this.apps.findIndex((app) => app.id === id);
        if (index < 0) throw new Refused(404, "Not found");
        this.apps[index] = { ...this.checkApp(body as App, id), id };
        return this.apps[index];
      }
      case "DELETE /access/apps/:id":
        return this.remove(this.apps, (app) => app.id === id);
      case "PUT /workers/domains":
        return this.attach(body);
      case "PUT /tags":
        return this.setTags(body);
      default:
        if (method === "DELETE" && path.startsWith("/workers/domains/")) {
          return this.remove(this.domains, (domain) => domain.id === id);
        }
        throw new Refused(404, `Nothing is at ${path}`);
    }
  }

  private async answer(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace("/client/v4", "").replace(`/accounts/${account}`, "");
    const asked = `${request.method} ${path}`;
    this.asked.push(asked);
    try {
      if (request.headers.get("Authorization") !== `Bearer ${token}`) {
        throw new Refused(401, "Sign in");
      }
      if (this.refuses !== undefined && asked.startsWith(this.refuses)) {
        throw new Refused(403, "Not allowed");
      }
      if (request.method === "GET") {
        return Response.json({ success: true, ...this.read(path, url.searchParams) });
      }
      const text = await request.text();
      const result = this.change(request.method, path, text ? JSON.parse(text) : {});
      this.changes.push(asked);
      this.watch?.();
      return Response.json({ success: true, result });
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      const { status, message } = error;
      return Response.json({ success: false, errors: [{ code: 1, message }] }, { status });
    }
  }
}
