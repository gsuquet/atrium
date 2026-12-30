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
  hostOf,
  isOpen,
  type Lead,
  leadsTo,
  mark,
  type Open,
  overlap,
  ruleNames,
  startMark,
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
  notOpen: string[];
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

const speaksThere: Record<ResourceType, string> = {
  database: "SQLite",
  "file-storage": "S3",
  queue: "Cloudflare Queues",
  cache: "Workers KV",
};
const isSpoken = (type: ResourceType, speaks = speaksThere[type]) =>
  speaks.toLowerCase() === speaksThere[type].toLowerCase();

function notHandedOver(
  what: string,
  { name, project: other, earlier }: Thing,
  project: string,
  started: string | undefined,
) {
  if (other !== undefined) {
    return `${what} ${name} belongs to the project ${other}, as its tag ${mark} says`;
  }
  const tags = [`${mark} with the value ${project}`];
  if (started !== undefined) tags.push(`${startMark} with the value ${started}`);
  const handOver = `give it the tag ${tags.join(" and the tag ")}`;
  if (earlier !== undefined) {
    const only = started === undefined ? `, without the tag ${startMark}` : "";
    return `${what} ${name} belongs to an earlier project called ${earlier}, as its tags say. Choose another name. If it is really of this project, ${handOver}${only} on Cloudflare`;
  }
  return `${what} ${name} exists already, and Atrium did not make it. To hand it over, ${handOver} on Cloudflare`;
}

const missingRule = (open: Open) =>
  `Cloudflare Access needs exactly one policy called “${ruleNames[open]}” that ${open === "internet" ? "bypasses" : "allows"}`;

const notInOffer = (name: string, type: string) =>
  `Cloudflare cannot run ${name}: platform.yaml offers no ${type} there`;

const widths: Record<Open, number> = { platform: 1, "sign-in": 2, internet: 3 };
const everyone = 4;

const knownAs = (rule: string, rules: Found["rules"]) =>
  (Object.keys(widths) as Open[]).find((open) => rules[open] === rule);

function isTooWide(door: Door | undefined, open: Open | undefined, rules: Found["rules"]) {
  const canTell = open === undefined || rules[open] !== undefined;
  const widthOf = (rule: string) => {
    const known = knownAs(rule, rules);
    if (known) return widths[known];
    return canTell ? widths.internet : 0;
  };
  const width = door ? Math.max(0, ...door.rules.map(widthOf)) : canTell ? everyone : 0;
  return width > (open ? widths[open] : 0);
}

const isGuardedBy = (door: Door, rule: string) => door.rules.length === 1 && door.rules[0] === rule;

class Planner {
  readonly shuts: Step[] = [];
  readonly narrows: Step[] = [];
  readonly makes: Step[] = [];
  readonly addresses: Step[] = [];
  readonly workers: Step[] = [];
  readonly attaches: Step[] = [];
  readonly waits: string[] = [];
  readonly notOpen: string[] = [];
  readonly stops: string[] = [];
  readonly notes: string[] = [];
  readonly project: string;
  readonly started: string | undefined;
  readonly found: Found;
  readonly endpoints: readonly WantedEndpoint[];

  constructor(
    project: string,
    started: string | undefined,
    found: Found,
    endpoints: readonly WantedEndpoint[],
  ) {
    this.project = project;
    this.started = started;
    this.found = found;
    this.endpoints = endpoints;
  }

  private mine(name: string): FoundWorker | undefined {
    return this.found.workers.find(
      (worker) => worker.name === name && worker.project === this.project,
    );
  }

  private myDoor(address: string): Door | undefined {
    return this.found.doors.find(
      ({ project, hosts }) => project === this.project && hosts.includes(address),
    );
  }

  private isClosing(address: string): boolean {
    return this.shuts.some((step) => "address" in step && step.address === address);
  }

  private isNarrowing(address: string): boolean {
    return this.narrows.some((step) => step.do === "guard address" && step.address === address);
  }

  component(component: WantedComponent) {
    const { project, found } = this;
    const { name, type, source, retired, notOffered, elsewhere } = component;
    const worker = found.workers.find((one) => one.name === name);
    if (elsewhere && !this.mine(name)) return;
    if (worker && worker.project !== project) {
      this.stops.push(notHandedOver("The Worker", worker, project, this.started));
    } else if (retired) {
      if (!worker) return;
      this.retire(worker);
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
      if (!worker?.hasCode) {
        this.waits.push(
          `${name} has no code yet: connect ${source.repository} to the Worker ${name} on Cloudflare`,
        );
      }
      if (worker) return;
      if (notOffered) this.stops.push(notInOffer(name, type));
      this.makes.push({ do: "make worker", name });
      const rule = found.rules.platform;
      if (rule === undefined) this.stops.push(missingRule("platform"));
      else this.makes.push({ do: "guard worker", worker: name, rule });
    }
  }

  shut(name: string) {
    const worker = this.mine(name);
    if (worker) this.retire(worker);
  }

  private isTakenAway(address: string): boolean {
    return this.endpoints.some(
      (one) => one.address === address && !one.kept && !isOpen(one.openTo),
    );
  }

  private retire({ id, name, hosts }: FoundWorker) {
    const { found } = this;
    const leads = found.leads.filter(({ worker }) => worker === name);
    for (const { address: from } of leads) {
      const address = hostOf(from);
      this.shutDoor(this.myDoor(address), address);
    }
    const doors = found.doors.filter(({ workers }) => workers.includes(id));
    const door = doors.find((one) => one.project === this.project);
    if (door ? door.rules.length > 0 : doors.length === 0) {
      this.narrows.push({ do: "guard worker", worker: name, ...(door ? { door: door.id } : {}) });
    }
    const stays = leads.filter(({ address, domain }) => !domain || !this.isTakenAway(address));
    const ways = [...hosts, ...stays.map(({ address }) => hostOf(address))];
    const isShut = (one: Door) =>
      one === door ||
      this.shuts.some((step) => step.do === "guard address" && step.door === one.id);
    for (const other of found.doors.filter((one) => !isShut(one))) {
      const isOnIt =
        other.workers.includes(id) ||
        other.previews.includes(id) ||
        other.hosts.some((host) => ways.some((way) => overlap(host, way)));
      if (isOnIt && other.rules.length > 0) {
        this.stops.push(
          `${name} is retired, but the sign-in “${other.name}” still lets people in, and Atrium does not change it. Delete it on Cloudflare`,
        );
      }
    }
  }

  private isCovered({ address, domain }: Lead): boolean {
    return (
      domain !== undefined &&
      (this.isClosing(address) || this.myDoor(address) !== undefined || this.isNarrowing(address))
    );
  }

  private willOpen({ address, worker }: Lead): boolean {
    return this.endpoints.some(
      (one) => one.address === address && !one.kept && one.openTo !== "nobody" && one.to === worker,
    );
  }

  keepSignIn({ name, retired }: WantedComponent) {
    const { project, found } = this;
    const worker = this.mine(name);
    if (!worker || retired) return;
    const { id, hosts } = worker;
    const doors = found.doors.filter(({ workers }) => workers.includes(id));
    const door = doors.find((one) => one.project === project);
    const isOnIt = (other: Door) =>
      other.previews.includes(id) ||
      other.hosts.some((host) => hosts.some((way) => overlap(host, way)));
    for (const other of found.doors.filter(isOnIt)) {
      this.notes.push(
        `The sign-in “${other.name}” on the previews or the workers.dev address of ${name} was made by hand, and stays as it is`,
      );
    }
    const old = doors.find((one) => one.earlier !== undefined);
    if (!door && old) {
      this.stops.push(notHandedOver("The sign-in", old, project, this.started));
      return;
    }
    if (!door && doors.length > 0) {
      this.notes.push(`The sign-in in front of ${name} was made by hand, and stays as it is`);
      return;
    }
    const rule = found.rules.platform;
    if (rule === undefined) this.stops.push(missingRule("platform"));
    if (rule !== undefined && door && isGuardedBy(door, rule)) return;
    const leads = found.leads.filter((lead) => lead.worker === name);
    const open = leads.filter((lead) => !this.isCovered(lead));
    const step: Step = {
      do: "guard worker",
      worker: name,
      ...(rule === undefined ? {} : { rule }),
      ...(door ? { door: door.id } : {}),
    };
    if ((door || open.length === 0) && isTooWide(door, "platform", found.rules)) {
      this.narrows.push(step);
      return;
    }
    if (rule === undefined) return;
    const lost = door ? [] : open.filter((lead) => !this.willOpen(lead));
    this.stops.push(
      ...lost.map(({ address, domain }) =>
        domain === undefined
          ? `The route ${address} leads to ${name}, and Atrium gives a Worker a custom domain instead. Take the route away on Cloudflare`
          : `${address} leads to ${name} on Cloudflare, and Git does not open it there, so it would ask for a sign-in. Open it in Git, or take it away on Cloudflare`,
      ),
    );
    this.workers.push(step);
  }

  resource({ name, type, speaks, retired, notOffered }: WantedResource) {
    const { project, found } = this;
    const what = `The ${storeWords[type]}`;
    const store = found.stores[type].find((one) => one.name === name);
    if (retired) {
      if (store?.project === project && retired.over) {
        this.notes.push(
          `${what} ${name} was kept until ${retired.until}. Delete it by hand on Cloudflare: this program deletes no data`,
        );
      }
    } else if (found.unread.has(type)) {
      this.stops.push(
        `Cloudflare does not show its ${storeWords[type]}s: ${found.unread.get(type)}`,
      );
    } else if (!isStoreName(name, type)) {
      this.stops.push(badName(name, type === "file-storage" ? 3 : 1));
    } else if (store && store.project !== project) {
      this.stops.push(notHandedOver(what, store, project, this.started));
    } else if (!store) {
      if (notOffered) this.stops.push(notInOffer(name, type));
      if (!isSpoken(type, speaks)) {
        this.stops.push(
          `Cloudflare cannot make ${name}: platform.yaml promises a ${storeWords[type]} that speaks ${speaks}, and the one of Cloudflare speaks ${speaksThere[type]}`,
        );
      }
      this.makes.push({ do: "make store", name, type });
    }
  }

  endpoint(endpoint: WantedEndpoint) {
    const { found } = this;
    const { address, to, openTo, kept, under, elsewhere } = endpoint;
    if (kept) {
      this.notes.push(
        `The platform keeps ${address} for itself, so Atrium opens it to nobody else`,
      );
    }
    const leads = found.leads.filter((lead) => leadsTo(lead, address));
    const doors = found.doors.filter(({ hosts }) => hosts.includes(address));
    const door = this.myDoor(address);
    if (isOpen(openTo)) {
      const rule = found.rules[openTo];
      if (door && !this.isClosing(address) && isTooWide(door, openTo, found.rules)) {
        const isKnown = door.rules.every((one) => knownAs(one, found.rules));
        if (rule !== undefined && isKnown) {
          this.narrows.push({ do: "guard address", address, open: openTo, rule, door: door.id });
        } else {
          this.shutDoor(door, address);
        }
      }
      if (kept) return;
      const stops = this.obstacles(address, to, leads, doors);
      if (rule === undefined) stops.push(missingRule(openTo));
      if (under !== undefined && leads.length === 0 && !door) {
        stops.push(`${under} belongs to another project, so only that project can open ${address}`);
      }
      this.stops.push(...stops);
      if (stops.length === 0) this.open(address, to, openTo, leads, door);
      return;
    }
    if (openTo === "projects") {
      this.notes.push(
        `${address} is closed on the internet: other projects reach ${to} with a service binding`,
      );
    }
    this.shutDoor(door, address);
    const isOpenByHand = found.doors.some(
      (one) => one !== door && one.rules.length > 0 && one.hosts.includes(address),
    );
    for (const lead of leads) {
      if (!kept && lead.domain && this.mine(lead.worker)) {
        this.shuts.push({ do: "detach", address, domain: lead.domain });
      } else if (!elsewhere && (!door || isOpenByHand)) {
        this.stops.push(
          `${lead.address} still leads to the Worker ${lead.worker}, and Atrium does not change that. Take it away on Cloudflare to close ${address}`,
        );
      }
    }
  }

  private shutDoor(door: Door | undefined, address: string) {
    if (!door?.rules.length || this.isClosing(address)) return;
    this.shuts.push({ do: "guard address", address, door: door.id });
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
    if (found.unread.has(address)) {
      stops.push(
        `Cloudflare does not show the DNS records of ${address}: ${found.unread.get(address)}`,
      );
    }
    if (found.elsewhere.has(address)) {
      stops.push(`${address} leads somewhere else already, as its DNS records on Cloudflare say`);
    }
    const other = doors.find((one) => one.project !== project);
    if (other?.project !== undefined || other?.earlier !== undefined) {
      stops.push(notHandedOver("The sign-in", other, project, this.started));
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
    const worker = this.mine(to);
    if (!worker?.hasCode) {
      this.waits.push(`${address} opens once ${to} has its code`);
      this.notOpen.push(address);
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
    const inFront = found.doors.find(({ workers }) => workers.includes(worker.id));
    const isPublic = !door && domain && isTooWide(inFront, open, found.rules);
    if (isPublic) this.narrows.push({ ...at, open, rule });
    else if (!this.isNarrowing(address) && !(door && isGuardedBy(door, rule))) {
      this.addresses.push({ ...at, open, rule });
    }
    if (!domain || domain.off) this.attaches.push(attach);
  }

  plan(): ProjectPlan {
    const { project, notes } = this;
    const closes = [...this.shuts, ...this.narrows];
    const stops = [...new Set(this.stops)];
    return stops.length > 0
      ? { project, closes, steps: [], waits: [], notOpen: [], stops, notes }
      : {
          project,
          closes,
          steps: [...this.makes, ...this.addresses, ...this.workers, ...this.attaches],
          waits: this.waits,
          notOpen: this.notOpen,
          stops,
          notes,
        };
  }
}

function leftOver(
  { components, resources, endpoints, retired, faults }: Wanted,
  found: Found,
): string[] {
  const broken = new Set(faults.map(({ project }) => project));
  if (broken.has(undefined)) return [];
  const isLeft = ({ project }: Thing) => project !== undefined && !broken.has(project);
  const stores = Object.entries(found.stores).flatMap(([type, some]) =>
    some.filter(({ name }) => !resources.some((one) => one.name === name && one.type === type)),
  );
  const isOver = ({ project }: Thing) => project !== undefined && retired.includes(project);
  const workers = found.workers.filter(
    (worker) => !isOver(worker) && !components.some(({ name }) => name === worker.name),
  );
  const leads = found.leads.filter(({ address, worker, domain }) => {
    const owner = found.workers.find(({ name }) => name === worker);
    return (
      domain &&
      owner &&
      isLeft(owner) &&
      !isOver(owner) &&
      !endpoints.some((one) => one.address === address)
    );
  });
  const earlier = [...found.workers, ...Object.values(found.stores).flat()].filter(
    (one) => one.earlier !== undefined,
  );
  return [
    ...earlier.map(
      (one) =>
        `${one.name} is of an earlier project called ${one.earlier}. It stays as it is: delete it by hand on Cloudflare when nobody needs it`,
    ),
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
  const { components, resources, endpoints, retired, started, faults } = wanted;
  const orphans = found.workers.flatMap(({ name, project }) =>
    project !== undefined &&
    retired.includes(project) &&
    !components.some((one) => one.name === name && one.project === project)
      ? [{ name, project }]
      : [],
  );
  const shut = [...wanted.shut, ...orphans];
  const names = new Set(
    [...components, ...resources, ...endpoints, ...shut, ...faults].flatMap(
      ({ project }) => project ?? [],
    ),
  );
  const projects = [...names].sort().map((project) => {
    const isIts = (one: { project?: string }) => one.project === project;
    const planner = new Planner(project, started.get(project), found, endpoints.filter(isIts));
    planner.stops.push(...faults.filter(isIts).map(({ path, text }) => `${path}: ${text}`));
    for (const one of components.filter(isIts)) planner.component(one);
    for (const { name } of shut.filter(isIts)) planner.shut(name);
    for (const one of resources.filter(isIts)) planner.resource(one);
    for (const one of planner.endpoints) planner.endpoint(one);
    for (const one of components.filter(isIts)) planner.keepSignIn(one);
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
