import type { ResourceType, Wanted, WantedComponent, WantedEndpoint } from "@atrium/core";
import {
  type Door,
  type Found,
  type FoundWorker,
  isOpen,
  mark,
  type Open,
  ruleNames,
  type Thing,
  zoneOf,
} from "./found.ts";

export type Step =
  | { do: "make worker"; project: string; name: string }
  | { do: "make store"; project: string; name: string; type: ResourceType }
  | {
      do: "guard address";
      project: string;
      address: string;
      open: Open;
      rule: string;
      door?: string;
    }
  | { do: "guard worker"; project: string; worker: string; rule?: string; door?: string }
  | { do: "attach"; project: string; address: string; worker: string; zone: string }
  | { do: "detach"; project: string; address: string; domain: string }
  | { do: "unguard"; project: string; address: string; door: string };

export interface ProjectPlan {
  project: string;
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

const order: Step["do"][] = [
  "make worker",
  "make store",
  "guard address",
  "guard worker",
  "attach",
  "detach",
  "unguard",
];

const inOrder = (steps: readonly Step[]) =>
  order.flatMap((kind) => steps.filter((step) => step.do === kind));

const isSafe = (step: Step) =>
  step.do === "detach" ||
  step.do === "unguard" ||
  (step.do === "guard address" && step.door !== undefined) ||
  (step.do === "guard worker" && (step.door !== undefined || step.rule === undefined));

export const storeWords: Record<ResourceType, string> = {
  database: "database",
  "file-storage": "bucket",
  queue: "queue",
  cache: "cache",
};

const isName = (name: string) => /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name);

const badName = (name: string) =>
  `${name} cannot be a name on Cloudflare: use 3 to 63 small letters, numbers and dashes`;

const notHandedOver = (what: string, { name, project: other }: Thing, project: string) =>
  other === undefined
    ? `${what} ${name} exists already, and Atrium did not make it. To hand it over, give it the tag ${mark} with the value ${project} on Cloudflare`
    : `${what} ${name} belongs to the project ${other}, as its tag ${mark} says`;

const missingRule = (open: Open) =>
  `Cloudflare Access has no policy called “${ruleNames[open]}” that ${open === "internet" ? "bypasses" : "allows"}`;

const isGuardedBy = (door: Door, rules: readonly string[]) =>
  door.rules.length === rules.length && rules.every((rule) => door.rules.includes(rule));

class Planner {
  readonly steps: Step[] = [];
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

  component({ name, type, source, retired }: WantedComponent) {
    const { project, found } = this;
    const worker = found.workers.find((one) => one.name === name);
    if (retired) {
      if (worker?.project === project) this.guardWorker(worker, undefined);
      return;
    }
    if (type !== "web-app" && type !== "service") {
      this.stops.push(`Cloudflare cannot run ${name} yet: it is neither a web app nor a service`);
    } else if (!("repository" in source)) {
      this.stops.push(`Cloudflare cannot run ${name} yet: it is a ready-made image`);
    } else if (!isName(name)) {
      this.stops.push(badName(name));
    } else if (worker && worker.project !== project) {
      this.stops.push(notHandedOver("The Worker", worker, project));
    } else if (found.rules.platform === undefined) {
      this.stops.push(missingRule("platform"));
    } else {
      if (!worker) this.steps.push({ do: "make worker", project, name });
      if (!worker?.hasCode) {
        this.waits.push(
          `${name} has no code yet: connect ${source.repository} to the Worker ${name} on Cloudflare`,
        );
      }
      this.guardWorker(worker ?? { name }, found.rules.platform);
    }
  }

  private guardWorker(worker: { name: string; id?: string }, rule: string | undefined) {
    const { project, found, endpoints } = this;
    const { name } = worker;
    const doors = found.doors.filter((one) => one.worker !== undefined && one.worker === worker.id);
    const door = doors.find((one) => one.project === project);
    if (!door && doors.length > 0) {
      this.notes.push(
        rule === undefined
          ? `${name} is retired, but its sign-in on Cloudflare was made by hand, so whoever passes it still comes in`
          : `The sign-in in front of ${name} was made by hand, and stays as it is`,
      );
      return;
    }
    if (door && isGuardedBy(door, rule === undefined ? [] : [rule])) return;
    const unnamed = found.leads.filter(
      (lead) => lead.worker === name && !endpoints.some(({ address }) => address === lead.address),
    );
    if (!door && rule !== undefined && unnamed.length > 0) {
      this.stops.push(
        ...unnamed.map(
          ({ address }) =>
            `${address} leads to ${name} on Cloudflare, but not in Git, so it would ask for a sign-in. Describe it in Git, or take it away on Cloudflare`,
        ),
      );
      return;
    }
    this.steps.push({
      do: "guard worker",
      project,
      worker: name,
      ...(rule === undefined ? {} : { rule }),
      ...(door ? { door: door.id } : {}),
    });
  }

  resource({ name, type, retired }: Wanted["resources"][number]) {
    const { project, found } = this;
    const what = storeWords[type];
    const store = found.stores[type].find((one) => one.name === name);
    if (retired) {
      if (store?.project === project && retired.over) {
        this.notes.push(
          `The ${what} ${name} was kept until ${retired.until}. Delete it by hand on Cloudflare: this program deletes no data`,
        );
      }
    } else if (!isName(name)) {
      this.stops.push(badName(name));
    } else if (store && store.project !== project) {
      this.stops.push(notHandedOver(`The ${what}`, store, project));
    } else if (!store) {
      this.steps.push({ do: "make store", project, name, type });
    }
  }

  endpoint({ address, to, openTo, kept }: WantedEndpoint) {
    const { project, found } = this;
    if (kept) {
      this.notes.push(`The platform keeps ${address} for itself, so it stays as it is`);
      return;
    }
    const domain = found.leads.find((lead) => lead.domain && lead.address === address);
    const doors = found.doors.filter(({ hosts }) => hosts.includes(address));
    if (isOpen(openTo)) {
      this.open(address, to, openTo, domain, doors);
      return;
    }
    if (openTo === "projects") {
      this.notes.push(
        `${address} is closed on the internet: other projects reach ${to} with a service binding`,
      );
    }
    if (domain?.domain && this.mine(domain.worker)) {
      this.steps.push({ do: "detach", project, address, domain: domain.domain });
    }
    for (const door of doors.filter((one) => one.project === project)) {
      this.steps.push({ do: "unguard", project, address, door: door.id });
    }
  }

  private open(
    address: string,
    to: string,
    open: Open,
    domain: Found["leads"][number] | undefined,
    doors: readonly Door[],
  ) {
    const { project, found } = this;
    const zone = zoneOf(found.zones, address);
    const rule = found.rules[open];
    const other = doors.find((one) => one.project !== project);
    const [door] = doors;
    const before = this.stops.length;
    if (domain && !this.mine(domain.worker)) {
      this.stops.push(
        `${address} leads to the Worker ${domain.worker}, which is not one of ${project}`,
      );
    }
    if (found.elsewhere.has(address)) {
      this.stops.push(
        `${address} leads somewhere else already, as its DNS records on Cloudflare say`,
      );
    }
    if (other) {
      this.stops.push(
        `The sign-in “${other.name}” on Cloudflare is about ${address}, and Atrium did not make it. Delete it, or keep the address out of Git`,
      );
    }
    if (rule === undefined) this.stops.push(missingRule(open));
    if (!zone) this.stops.push(`Cloudflare does not hold the domain of ${address}`);
    if (this.stops.length > before || rule === undefined || !zone) return;
    if (!this.mine(to)?.hasCode) {
      this.waits.push(`${address} opens once ${to} has its code`);
      return;
    }
    if (!door || !isGuardedBy(door, [rule])) {
      this.steps.push({
        do: "guard address",
        project,
        address,
        open,
        rule,
        ...(door ? { door: door.id } : {}),
      });
    }
    if (domain?.worker !== to) {
      this.steps.push({ do: "attach", project, address, worker: to, zone: zone.id });
    }
  }

  plan(): ProjectPlan {
    const { project, notes } = this;
    const stops = [...new Set(this.stops)];
    const steps = inOrder(this.steps);
    return stops.length > 0
      ? { project, steps: steps.filter(isSafe), waits: [], stops, notes }
      : { project, steps, waits: this.waits, stops, notes };
  }
}

function leftOver({ components, resources, endpoints, faults }: Wanted, found: Found): string[] {
  const broken = new Set(faults.map(({ project }) => project));
  const isLeft = ({ project }: Thing) => project !== undefined && !broken.has(project);
  const isWanted = (names: readonly { name: string }[], { name }: Thing) =>
    names.some((one) => one.name === name);
  const things = [
    ...found.workers.filter((one) => isLeft(one) && !isWanted(components, one)),
    ...Object.values(found.stores)
      .flat()
      .filter((one) => isLeft(one) && !isWanted(resources, one)),
  ];
  const addresses = found.leads.filter(({ address, worker, domain }) => {
    const owner = found.workers.find(({ name }) => name === worker);
    return domain && owner && isLeft(owner) && !endpoints.some((one) => one.address === address);
  });
  return [
    ...things.map(
      ({ name, project }) =>
        `${name} of ${project} is on Cloudflare, but Git does not ask for it there. It stays as it is`,
    ),
    ...addresses.map(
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
  const projects = [...names].sort().map((project): ProjectPlan => {
    const isIts = (one: { project?: string }) => one.project === project;
    const mistakes = faults.filter(isIts);
    if (mistakes.length > 0) {
      const stops = mistakes.map(({ path, text }) => `${path}: ${text}`);
      return { project, steps: [], waits: [], stops, notes: [] };
    }
    const planner = new Planner(project, found, endpoints.filter(isIts));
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
