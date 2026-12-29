import type { ResourceType, Wanted } from "@atrium/core";
import type { Cloudflare } from "cloudflare";

export const ruleNames = {
  internet: "Atrium: internet",
  "sign-in": "Atrium: sign-in",
  platform: "Atrium: platform",
} as const;

export type Open = keyof typeof ruleNames;

export interface Thing {
  id: string;
  name: string;
  project?: string;
}

export interface FoundWorker extends Thing {
  hasCode: boolean;
}

export interface Door extends Thing {
  workers: string[];
  previews: string[];
  hosts: string[];
  rules: string[];
}

export interface Lead {
  address: string;
  worker: string;
  domain?: string;
  off?: boolean;
}

export interface Found {
  workers: FoundWorker[];
  stores: Record<ResourceType, Thing[]>;
  doors: Door[];
  leads: Lead[];
  zones: { id: string; name: string }[];
  rules: Partial<Record<Open, string>>;
  elsewhere: ReadonlySet<string>;
}

export const mark = "atrium-project";

export const storeTags = {
  database: "d1_database",
  "file-storage": "r2_bucket",
  queue: "queue",
  cache: "kv_namespace",
} as const satisfies Record<ResourceType, string>;

type Tag = (typeof storeTags)[ResourceType] | "worker" | "access_application";

export const isOpen = (audience: string): audience is Open => Object.hasOwn(ruleNames, audience);

export const zoneOf = (zones: Found["zones"], address: string) =>
  zones
    .filter(({ name }) => address === name || address.endsWith(`.${name}`))
    .sort((one, other) => other.name.length - one.name.length)[0];

export function leadsTo({ address: from, domain }: Lead, address: string): boolean {
  if (domain) return from === address;
  const host = hostOf(from.replace(/^\w+:\/\//, ""));
  return host.startsWith("*") ? address.endsWith(host.slice(1)) : host === address;
}

async function all<Item>(items: AsyncIterable<Item>): Promise<Item[]> {
  const found: Item[] = [];
  for await (const item of items) found.push(item);
  return found;
}

function needed(text: string | undefined, what: string): string {
  if (text === undefined || text === "")
    throw new Error(`Cloudflare gave ${what} without its name`);
  return text;
}

type Mark = Cloudflare.ResourceTagging.ResourceTaggingListResponse;
type App = Partial<Cloudflare.ZeroTrust.Access.ApplicationListResponse.SelfHostedApplication>;

const hostOf = (uri: string) => (uri.split("/")[0] ?? "").toLowerCase();

async function buckets(cloudflare: Cloudflare, account_id: string) {
  const found: { id: string; name: string }[] = [];
  for (;;) {
    const last = found.at(-1)?.name;
    const page = await cloudflare.r2.buckets.list({
      account_id,
      per_page: 1000,
      ...(last === undefined ? {} : { start_after: last }),
    });
    const names = (page.buckets ?? []).map(({ name }) => needed(name, "a bucket"));
    if (names.length === 0) return found;
    found.push(...names.map((name) => ({ id: name, name })));
  }
}

const storesIn = (
  cloudflare: Cloudflare,
  account_id: string,
): Record<ResourceType, () => Promise<{ id: string; name: string }[]>> => ({
  database: async () =>
    (await all(cloudflare.d1.database.list({ account_id }))).map(({ uuid, name }) => ({
      id: needed(uuid, "a database"),
      name: needed(name, "a database"),
    })),
  "file-storage": () => buckets(cloudflare, account_id),
  queue: async () =>
    (await all(cloudflare.queues.list({ account_id }))).map(({ queue_id, queue_name }) => ({
      id: needed(queue_id, "a queue"),
      name: needed(queue_name, "a queue"),
    })),
  cache: async () =>
    (await all(cloudflare.kv.namespaces.list({ account_id }))).map(({ id, title }) => ({
      id,
      name: title,
    })),
});

async function marksIn(cloudflare: Cloudflare, account_id: string): Promise<Mark[]> {
  const found: Mark[] = [];
  let cursor: string | undefined;
  do {
    const page = await cloudflare.resourceTagging.list({
      account_id,
      tag: [mark],
      ...(cursor === undefined ? {} : { cursor }),
    });
    found.push(...page.result);
    cursor = (page.result_info as { cursor?: string | null }).cursor ?? undefined;
  } while (cursor !== undefined);
  return found;
}

export async function findIn(
  cloudflare: Cloudflare,
  account_id: string,
  { resources, endpoints }: Wanted,
): Promise<Found> {
  const marks = await marksIn(cloudflare, account_id);
  const projectOf = (type: Tag, id: string) => {
    const project = marks.find((one) => one.type === type && one.id === id)?.tags[mark];
    return project === undefined ? {} : { project };
  };

  const storesHere = storesIn(cloudflare, account_id);
  const storesOf = async (type: ResourceType) => {
    const tag = storeTags[type];
    const isUsed =
      resources.some((resource) => resource.type === type) || marks.some((one) => one.type === tag);
    const stores = isUsed ? await storesHere[type]() : [];
    return stores.map((store) => ({ ...store, ...projectOf(tag, store.id) }));
  };

  const [workers, apps, policies, domains, zones] = await Promise.all([
    all(cloudflare.workers.beta.workers.list({ account_id })),
    all(cloudflare.zeroTrust.access.applications.list({ account_id })) as Promise<App[]>,
    all(cloudflare.zeroTrust.access.policies.list({ account_id })),
    all(cloudflare.workers.domains.list({ account_id })),
    all(cloudflare.zones.list({ account: { id: account_id }, status: "active" })),
  ]);
  const routes = await Promise.all(
    zones.map(({ id }) => all(cloudflare.workers.routes.list({ zone_id: id }))),
  );

  const attached = new Set(domains.map(({ hostname }) => hostname));
  const elsewhere = new Set<string>();
  for (const { address, openTo } of endpoints) {
    const zone = zoneOf(zones, address);
    if (!isOpen(openTo) || attached.has(address) || !zone) continue;
    const records = await all(
      cloudflare.dns.records.list({ zone_id: zone.id, name: { exact: address } }),
    );
    if (records.some(({ type }) => ["A", "AAAA", "CNAME"].includes(type))) elsewhere.add(address);
  }

  const ruleOf = (open: Open) => {
    const decision = open === "internet" ? "bypass" : "allow";
    const found = policies.filter(
      (policy) => policy.name === ruleNames[open] && policy.decision === decision,
    );
    const [only] = found;
    return found.length === 1 && only?.id ? { [open]: only.id } : {};
  };

  return {
    workers: workers.map(({ id, name, deployed_on }) => ({
      id,
      name,
      hasCode: Boolean(deployed_on),
      ...projectOf("worker", id),
    })),
    stores: {
      database: await storesOf("database"),
      "file-storage": await storesOf("file-storage"),
      queue: await storesOf("queue"),
      cache: await storesOf("cache"),
    },
    doors: apps.map((app) => {
      const { domain, destinations = [], self_hosted_domains = [], policies: rules = [] } = app;
      const id = needed(app.id, "a sign-in");
      const idsOf = (type: "worker" | "preview_worker") =>
        destinations.flatMap((one) => (one.type === type ? [one.worker_id] : []));
      const isChanged = destinations.some((one) => "overrides" in one && one.overrides?.length);
      const uris = destinations.flatMap((one) => ("uri" in one && one.uri ? [one.uri] : []));
      const hosts = [domain ?? "", ...uris, ...self_hosted_domains].map(hostOf).filter(Boolean);
      return {
        id,
        name: app.name ?? id,
        workers: idsOf("worker"),
        previews: idsOf("preview_worker"),
        hosts: [...new Set(hosts)],
        rules: [
          ...rules.map((rule) => rule.id ?? "made by hand"),
          ...(isChanged ? ["made by hand"] : []),
        ],
        ...projectOf("access_application", id),
      };
    }),
    leads: [
      ...domains.map(({ hostname, service, id, enabled }) => ({
        address: hostname,
        worker: service,
        domain: id,
        off: !enabled,
      })),
      ...routes
        .flat()
        .flatMap(({ pattern, script }) => (script ? [{ address: pattern, worker: script }] : [])),
    ],
    zones: zones.map(({ id, name }) => ({ id, name })),
    rules: { ...ruleOf("internet"), ...ruleOf("sign-in"), ...ruleOf("platform") },
    elsewhere,
  };
}
