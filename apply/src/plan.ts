import type {
  ResourceType,
  Wanted,
  WantedComponent,
  WantedEndpoint,
  WantedResource,
} from "@atrium/core";
import {
  type Door,
  type Found,
  type FoundWorker,
  isOpen,
  type Lead,
  leadsTo,
  mark,
  type Open,
  ruleNames,
  type Thing,
  zoneOf,
} from "./found.ts";

export type Step =
  | { do: "make worker"; name: string }
  | { do: "make store"; name: string; type: ResourceType }
  | { do: "guard address"; address: string; open?: Open; rule?: string; door?: string }
  | { do: "guard worker"; worker: string; rule?: string; door?: string }
  | { do: "attach"; address: string; worker: string; zone: string; moves: boolean }
  | { do: "detach"; address: string; domain: string };

export interface ProjectPlan {
  project: string;
  closes: Step[];
  steps: Step[];
  waits: string[];
  stops: string[];
  notes: string[];
}

export interface Plan {
  projects: ProjectPlan[];
  stops: string[];
  notes: string[];
}

export const storeWords: Record<ResourceType, string> = {
  database: "database",
  "file-storage": "bucket",
  queue: "queue",
  cache: "cache",
};

const isWorkerName = (name: string) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(name);
const isStoreName = (name: string, type: ResourceType) =>
  isWorkerName(name) && (type !== "file-storage" || name.length > 2);

const badName = (name: string, least: number) =>
  `${name} cannot be a name on Cloudflare: use ${least} to 63 small letters, numbers and dashes`;

const notHandedOver = (what: string, { name, project: other }: Thing, project: string) =>
  other === undefined
    ? `${what} ${name} exists already, and Atrium did not make it. To hand it over, give it the tag ${mark} with the value ${project} on Cloudflare`
    : `${what} ${name} belongs to the project ${other}, as its tag ${mark} says`;

const missingRule = (open: Open) =>
  `Cloudflare Access has no policy called “${ruleNames[open]}” that ${open === "internet" ? "bypasses" : "allows"}`;

const widths: Record<Open, number> = { platform: 1, "sign-in": 2, internet: 3 };
const everyone = 4;

const knownAs = (rule: string, rules: Found["rules"]) =>
  (Object.keys(widths) as Open[]).find((open) => rules[open] === rule);

function isTooWide(door: Door | undefined, open: Open | undefined, rules: Found["rules"]) {
  const canTell = open === undefined || rules[open] !== undefined;
  const widthOf = (rule: string) => {
    const known = knownAs(rule, rules);
    if (known) return widths[known];
    return canTell ? everyone : 0;
  };
  const width = door ? Math.max(0, ...door.rules.map(widthOf)) : widthOf("no door");
  return width > (open ? widths[open] : 0);
}

const isGuardedBy = (door: Door, rule: string) => door.rules.length === 1 && door.rules[0] === rule;

class Planner {
  readonly closes: Step[] = [];
  readonly makes: Step[] = [];
  readonly addresses: Step[] = [];
  readonly workers: Step[] = [];
  readonly attaches: Step[] = [];
  readonly waits: string[] = [];
  readonly stops: string[] = [];
  readonly notes: string[] = [];
  readonly project: string;
  readonly found: Found;
  readonly endpoints: readonly WantedEndpoint[];

  constructor(project: string, found: Found, endpoints: readonly WantedEndpoint[]) {
    this.project = project;
    this.found = found;
    this.endpoints = endpoints;
  }

  private mine(name: string): FoundWorker | undefined {
    return this.found.workers.find(
      (worker) => worker.name === name && worker.project === this.project,
    );
  }

  component(component: WantedComponent) {
    const { project, found } = this;
    const { name, type, source, retired } = component;
    const worker = found.workers.find((one) => one.name === name);
    if (worker && worker.project !== project) {
      this.stops.push(notHandedOver("The Worker", worker, project));
    } else if (retired) {
      if (!worker) return;
      this.guardWorker(worker, undefined);
      if (retired.over) {
        this.notes.push(
          `The Worker ${name} was kept until ${retired.until}. Delete it by hand on Cloudflare`,
        );
      }
    } else if (type !== "web-app" && type !== "service") {
      this.stops.push(`Cloudflare cannot run ${name} yet: it is neither a web app nor a service`);
    } else if (!("repository" in source)) {
      this.stops.push(`Cloudflare cannot run ${name} yet: it is a ready-made image`);
    } else if (!isWorkerName(name)) {
      this.stops.push(badName(name, 1));
    } else {
      if (!worker) this.makes.push({ do: "make worker", name });
      if (!worker?.hasCode) {
        this.waits.push(
          `${name} has no code yet: connect ${source.repository} to the Worker ${name} on Cloudflare`,
        );
      }
      this.guardWorker(worker ?? { name }, "platform");
    }
  }

  private willOpen({ address, worker }: Lead): boolean {
    return this.endpoints.some(
      (one) =>
        one.address === address &&
        !one.kept &&
        (one.openTo === "nobody" || one.openTo === "projects" || one.to === worker),
    );
  }

  private guardWorker(worker: { name: string; id?: string }, open: Open | undefined) {
    const { project, found } = this;
    const { name, id } = worker;
    const doors = id === undefined ? [] : found.doors.filter(({ workers }) => workers.includes(id));
    const door = doors.find((one) => one.project === project);
    if (id !== undefined && found.doors.some(({ previews }) => previews.includes(id))) {
      this.notes.push(`The previews of ${name} have a sign-in made by hand, which stays as it is`);
    }
    if (!door && doors.length > 0) {
      if (open) {
        this.notes.push(`The sign-in in front of ${name} was made by hand, and stays as it is`);
      } else {
        this.stops.push(
          `${name} is retired, but whoever passes its sign-in still comes in, because that was made by hand on Cloudflare`,
        );
      }
      return;
    }
    const rule = open && found.rules[open];
    if (open && rule === undefined) this.stops.push(missingRule(open));
    if (rule !== undefined && door && isGuardedBy(door, rule)) return;
    const step: Step = {
      do: "guard worker",
      worker: name,
      ...(rule === undefined ? {} : { rule }),
      ...(door ? { door: door.id } : {}),
    };
    const leads = found.leads.filter((lead) => lead.worker === name);
    const isSafe = door !== undefined || open === undefined || leads.length === 0;
    if (id !== undefined && isSafe && isTooWide(door, open, found.rules)) {
      this.closes.push(step);
      return;
    }
    if (rule === undefined) return;
    const lost = door ? [] : leads.filter((lead) => !this.willOpen(lead));
    this.stops.push(
      ...lost.map(
        ({ address }) =>
          `${address} leads to ${name} on Cloudflare, and Git does not open it there, so it would ask for a sign-in. Open it in Git, or take it away on Cloudflare`,
      ),
    );
    this.workers.push(step);
  }

  resource({ name, type, retired }: WantedResource) {
    const { project, found } = this;
    const what = `The ${storeWords[type]}`;
    const store = found.stores[type].find((one) => one.name === name);
    if (retired) {
      if (store?.project === project && retired.over) {
        this.notes.push(
          `${what} ${name} was kept until ${retired.until}. Delete it by hand on Cloudflare: this program deletes no data`,
        );
      }
    } else if (!isStoreName(name, type)) {
      this.stops.push(badName(name, type === "file-storage" ? 3 : 1));
    } else if (store && store.project !== project) {
      this.stops.push(notHandedOver(what, store, project));
    } else if (!store) {
      this.makes.push({ do: "make store", name, type });
    }
  }

  endpoint(endpoint: WantedEndpoint) {
    const { project, found } = this;
    const { address, to, openTo, kept } = endpoint;
    if (kept) {
      this.notes.push(`The platform keeps ${address} for itself, so Atrium does not touch it`);
      return;
    }
    const leads = found.leads.filter((lead) => leadsTo(lead, address));
    const doors = found.doors.filter(({ hosts }) => hosts.includes(address));
    const door = doors.find((one) => one.project === project);
    if (isOpen(openTo)) {
      const rule = found.rules[openTo];
      if (door && isTooWide(door, openTo, found.rules)) this.guard(door, address, openTo);
      const stops = this.obstacles(address, to, leads, doors);
      if (rule === undefined) stops.push(missingRule(openTo));
      this.stops.push(...stops);
      if (stops.length === 0) this.open(address, to, openTo, leads, door);
      return;
    }
    if (openTo === "projects") {
      this.notes.push(
        `${address} is closed on the internet: other projects reach ${to} with a service binding`,
      );
    }
    if (door && door.rules.length > 0) this.guard(door, address);
    for (const lead of leads) {
      if (lead.domain && this.mine(lead.worker)) {
        this.closes.push({ do: "detach", address, domain: lead.domain });
      } else if (!door) {
        this.stops.push(
          `${lead.address} still leads to the Worker ${lead.worker}, and Atrium did not make that. Take it away on Cloudflare to close ${address}`,
        );
      }
    }
  }

  private guard({ id }: Door, address: string, open?: Open) {
    const rule = open && this.found.rules[open];
    this.closes.push({
      do: "guard address",
      address,
      ...(open && rule !== undefined ? { open, rule } : {}),
      door: id,
    });
  }

  private obstacles(
    address: string,
    to: string,
    leads: readonly Lead[],
    doors: readonly Door[],
  ): string[] {
    const { project, found } = this;
    const stops: string[] = [];
    for (const { worker, domain, address: from } of leads) {
      if (domain ? !this.mine(worker) : worker !== to) {
        stops.push(
          `${from} leads to the Worker ${worker} on Cloudflare, not to ${to} of ${project}`,
        );
      }
    }
    if (found.elsewhere.has(address)) {
      stops.push(`${address} leads somewhere else already, as its DNS records on Cloudflare say`);
    }
    const other = doors.find((one) => one.project !== project);
    if (other?.project !== undefined) {
      stops.push(notHandedOver("The sign-in", other, project));
    } else if (other) {
      stops.push(
        `The sign-in “${other.name}” on Cloudflare is about ${address}, and Atrium did not make it. Delete it, or keep the address out of Git`,
      );
    }
    if (!zoneOf(found.zones, address)) {
      stops.push(`Cloudflare does not hold the domain of ${address}`);
    }
    return stops;
  }

  private open(
    address: string,
    to: string,
    open: Open,
    leads: readonly Lead[],
    door: Door | undefined,
  ) {
    const { found } = this;
    const rule = found.rules[open];
    const zone = zoneOf(found.zones, address);
    if (rule === undefined || !zone) return;
    if (!this.mine(to)?.hasCode) {
      this.waits.push(`${address} opens once ${to} has its code`);
      return;
    }
    const domain = leads.find((lead) => lead.domain);
    const moves = domain !== undefined && domain.worker !== to;
    const at = { do: "guard address", address, ...(door ? { door: door.id } : {}) } as const;
    const attach: Step = { do: "attach", address, worker: to, zone: zone.id, moves };
    if (moves) {
      this.addresses.push(at, attach, { ...at, open, rule });
      return;
    }
    const isNarrowed = this.closes.some(
      (step) => step.do === "guard address" && step.address === address,
    );
    if (!isNarrowed && !(door && isGuardedBy(door, rule))) {
      this.addresses.push({ ...at, open, rule });
    }
    if (!domain || domain.off) this.attaches.push(attach);
  }

  plan(): ProjectPlan {
    const { project, closes, notes } = this;
    const stops = [...new Set(this.stops)];
    return stops.length > 0
      ? { project, closes, steps: [], waits: [], stops, notes }
      : {
          project,
          closes,
          steps: [...this.makes, ...this.addresses, ...this.workers, ...this.attaches],
          waits: this.waits,
          stops,
          notes,
        };
  }
}

function leftOver({ components, resources, endpoints, faults }: Wanted, found: Found): string[] {
  const broken = new Set(faults.map(({ project }) => project));
  if (broken.has(undefined)) return [];
  const isLeft = ({ project }: Thing) => project !== undefined && !broken.has(project);
  const stores = Object.entries(found.stores).flatMap(([type, some]) =>
    some.filter(({ name }) => !resources.some((one) => one.name === name && one.type === type)),
  );
  const workers = found.workers.filter(({ name }) => !components.some((one) => one.name === name));
  const leads = found.leads.filter(({ address, worker, domain }) => {
    const owner = found.workers.find(({ name }) => name === worker);
    return domain && owner && isLeft(owner) && !endpoints.some((one) => one.address === address);
  });
  return [
    ...[...workers, ...stores]
      .filter(isLeft)
      .map(
        ({ name, project }) =>
          `${name} of ${project} is on Cloudflare, but Git does not ask for it there. It stays as it is`,
      ),
    ...leads.map(
      ({ address, worker }) =>
        `${address} leads to ${worker}, but Git does not ask for it. It stays as it is`,
    ),
  ];
}

export function planOf(wanted: Wanted, found: Found): Plan {
  const { components, resources, endpoints, faults } = wanted;
  const names = new Set(
    [...components, ...resources, ...endpoints, ...faults].flatMap(({ project }) => project ?? []),
  );
  const projects = [...names].sort().map((project) => {
    const isIts = (one: { project?: string }) => one.project === project;
    const planner = new Planner(project, found, endpoints.filter(isIts));
    planner.stops.push(...faults.filter(isIts).map(({ path, text }) => `${path}: ${text}`));
    for (const one of components.filter(isIts)) planner.component(one);
    for (const one of resources.filter(isIts)) planner.resource(one);
    for (const one of planner.endpoints) planner.endpoint(one);
    return planner.plan();
  });
  return {
    projects,
    stops: faults
      .filter(({ project }) => project === undefined)
      .map(({ path, text }) => `${path}: ${text}`),
    notes: leftOver(wanted, found),
  };
}
