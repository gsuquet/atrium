import type { Choice, Refused } from "./ask.ts";
import {
  type Audience,
  type Component,
  type Description,
  isAddress,
  type Platform,
  type Project,
} from "./description.ts";
import { partPath } from "./files.ts";
import { ok, type Path, row, specAt, write } from "./path.ts";
import { componentNamed, mistakeIn, namesOf, noProject, way } from "./path-common.ts";
import { type Unsettled, unsettled } from "./what-runs.ts";
import { peopleOf, upper } from "./words.ts";
import { goesLive, type World } from "./world.ts";

const widest = ["platform", "projects", "sign-in", "internet"] as const;
const reaches: Record<Audience, number> = {
  nobody: 0,
  projects: 1,
  platform: 2,
  "sign-in": 3,
  internet: 4,
};

const inGit = "Its owner can change the privacy in Git.";

export function closedTo(
  { name, privacy }: Pick<Project, "name" | "privacy">,
  audience: Audience,
): string | undefined {
  if (audience === "internet" && privacy !== "public") {
    return `${name} is not public, so it cannot open to everyone. ${inGit}`;
  }
  return audience === "sign-in" && privacy === "home"
    ? `${name} stays at home, so it cannot open to the internet. ${inGit}`
    : undefined;
}

function audiencesFor(project: Project): { choices: Choice<Audience>[]; refused: Refused[] } {
  const all = widest.map((value) => ({ value, text: upper(peopleOf(value, project.owner)) }));
  return {
    choices: all.filter(({ value }) => !closedTo(project, value)),
    refused: all.flatMap((one) => {
      const why = closedTo(project, one.value);
      return why ? [{ ...one, why }] : [];
    }),
  };
}

export const openWarning = (address: string) =>
  `Anyone in the world will be able to open ${address}, without signing in.`;

const toTypeFor = (audience: Audience, address: string) =>
  audience === "internet" ? { toType: address } : {};

export const canHaveEndpoint = ({ type }: Pick<Component, "type">) =>
  type === "web-app" || type === "service";

const answering = (world: World) => world.components.filter(canHaveEndpoint);

const atHome = (domain: string) => `home.${domain}`;

function unusedHere(world: World, address: string, component: Component): boolean {
  const { endpoints, components } = world.description;
  const found = endpoints.get(address);
  if (found?.project !== component.project) return false;
  return found.openTo === "nobody" || components.get(found.to)?.retired !== undefined;
}

const isFree = (world: World, address: string, component: Component) =>
  !world.description.taken.has(`endpoint ${address}`) || unusedHere(world, address, component);

const isShared = ({ domains }: Platform, address: string) =>
  domains.some((domain) => `.${atHome(domain)}`.endsWith(`.${address}`));

export function isKept(platform: Platform, address: string): boolean {
  return (
    platform.domains.some((domain) => address === atHome(domain)) ||
    platform.reserved.some(
      (kept) => address === kept || (!isShared(platform, kept) && address.endsWith(`.${kept}`)),
    )
  );
}

export function takenAbove(
  {
    endpoints,
    mistaken,
    taken,
    platform,
  }: Pick<Description, "endpoints" | "mistaken" | "taken"> & { platform: Platform },
  address: string,
  project: string,
): string | undefined {
  return address
    .split(".")
    .map((_, start, labels) => labels.slice(start).join("."))
    .slice(1)
    .find(
      (above) =>
        !isShared(platform, above) &&
        taken.has(`endpoint ${above}`) &&
        endpoints.get(above)?.project !== project &&
        !mistaken.some((one) => one.name === above && one.project === project),
    );
}

function freeAddress(world: World, component: Component, end: string): string {
  let address = `${component.name}.${end}`;
  const { reserved } = world.description.platform;
  const isOpen = () =>
    isFree(world, address, component) && !reserved.includes(address) && address !== atHome(end);
  for (let number = 2; !isOpen(); number += 1) {
    address = `${component.name}-${number}.${end}`;
  }
  return address;
}

export const underDomain = ({ domains }: Platform, address: string) =>
  domains.some((domain) => address === domain || address.endsWith(`.${domain}`));

const canOpenAgain = (world: World, address: string, to: string) =>
  isAddress(address) &&
  underDomain(world.description.platform, address) &&
  !isKept(world.description.platform, address) &&
  answering(world).some(({ name }) => name === to);

function addressFault(world: World, address: string, component: Component): string | undefined {
  const { domains } = world.description.platform;
  if (!isAddress(address)) {
    return `Write a full address, for example ${component.name}.${domains[0]}.`;
  }
  if (!underDomain(world.description.platform, address)) {
    return `Atrium can only open addresses under ${domains.join(" or ")}.`;
  }
  if (isKept(world.description.platform, address)) {
    return `The platform keeps ${address} for itself. Choose another address.`;
  }
  const { project } = component;
  const isIts = world.description.endpoints.get(address)?.project === project;
  const above = isIts ? undefined : takenAbove(world.description, address, project);
  if (above) {
    return `${above} belongs to another project, so only that project can open ${address}.`;
  }
  return isFree(world, address, component)
    ? undefined
    : `${address} is taken. Choose another address.`;
}

export const endpoint: Path = {
  name: "Open an endpoint",
  gives: "An address others can use",
  group: "Create",
  readsRuns: true,
  missing(world) {
    const none = noProject(world);
    if (none) return none;
    if (answering(world).length === 0) {
      return (
        mistakeIn(world) ?? {
          title: "First, add a component",
          text: "An address needs something that answers: a web app or a service.",
          way: way("Add a component", "component"),
        }
      );
    }
    return world.description.platform.domains.length > 0
      ? undefined
      : {
          title: "The platform has no domain yet",
          text: "Ask the people who run the platform to add one.",
        };
  },
  plan(world, ask) {
    const component = componentNamed(
      world,
      ask.choice({ key: "what", label: "To which component?", choices: namesOf(answering(world)) }),
    );
    const project = world.project(component.project);
    const audience = ask.choice({
      key: "who",
      label: "Who can reach it?",
      hint: "Its own project can always reach it.",
      ...audiencesFor(project),
    });
    const [domain] = world.description.platform.domains;
    const address = ask.text({
      key: "name",
      label: "Address",
      hint: "Atrium wrote this one. You can change it.",
      initial: freeAddress(
        world,
        component,
        project.privacy === "home" ? atHome(`${domain}`) : `${domain}`,
      ),
      check: (value) => addressFault(world, value, component),
    });

    const path = partPath(component.project, "endpoints", address);
    const before = world.description.endpoints.get(address);
    const isUnsure = unsettled(world.runs, address) !== undefined;
    const led = before && world.description.components.get(before.to);
    const people = peopleOf(audience, project.owner);
    const opens = before ? "Opens again" : "New address";
    return {
      project: component.project,
      things: [address],
      summary: `Open ${address} to ${people}`,
      changes: [
        row(isUnsure ? "Address" : opens, address),
        ...(before && before.to !== component.name ? [row("Led before to", before.to)] : []),
        row("Leads to", goesLive(world, component) ? component.name : `${component.name}, on Test`),
        row("Open to", upper(people)),
      ],
      checks: [
        ok(before ? "The address is still yours" : "The address is free"),
        ok(`The privacy of ${component.project} allows it`),
      ],
      warnings: [
        ...(audience === "internet" ? [openWarning(address)] : []),
        ...(led?.retired && led.name !== component.name
          ? [`${led.name} will not get this address back when you bring it back.`]
          : []),
      ],
      ...toTypeFor(audience, address),
      edit: write({
        [path]: { ...specAt(world, path), to: component.name, openTo: audience },
      }),
      steps: ["The address is made safe", `${address} answers`],
      done: { title: `${address} is open`, rows: [row("Open to", upper(people))] },
      stays: isUnsure
        ? `${address} stayed as it was`
        : `${component.name} went on running, without this address`,
      undo: way("Close it again", "reach", { what: address, who: "nobody" }),
    };
  },
};

function narrows(address: string, from: Audience, to: Audience, owner: string): string[] {
  if (reaches[to] >= reaches[from]) return [];
  const except = to === "nobody" ? "" : `, except ${peopleOf(to, owner)}`;
  return [`${address} stops working for ${peopleOf(from, owner)}${except}.`];
}

const reachable = (world: World) =>
  [...world.description.endpoints.values()].filter(
    ({ name, openTo, to }) =>
      world.components.some((component) => component.name === to) &&
      (openTo !== "nobody" || unsettled(world.runs, name)),
  );

const reachNow = {
  moving: { hint: "A change of it is still on its way.", why: "This is on its way already." },
  failed: {
    hint: "Its last change did not work, so Atrium cannot say who can today.",
    why: "Git asks for this already, but the change did not work.",
  },
} satisfies Record<Unsettled["state"], object>;

export const reach: Path = {
  name: "Change who can reach it",
  gives: "An address open to other people, or closed",
  group: "Change",
  readsRuns: true,
  missing(world) {
    const none = noProject(world);
    if (none || reachable(world).length > 0) return none;
    return (
      mistakeIn(world) ?? {
        title: "No address is open",
        text: "Only its own project can reach what you have.",
        way: way("Open an endpoint", "endpoint"),
      }
    );
  },
  plan(world, ask) {
    const address = ask.choice({
      key: "what",
      label: "Which address?",
      choices: namesOf(reachable(world)),
    });
    const found = reachable(world).find(({ name }) => name === address);
    if (!found) throw new Error(`No endpoint is called ${address}`);
    const { openTo, path, to } = found;
    const project = world.project(found.project);
    const { owner } = project;
    const { choices, refused } = audiencesFor(project);
    const change = unsettled(world.runs, address);
    const unsure = change && reachNow[change.state];
    const today = { value: openTo, text: upper(peopleOf(openTo, owner)) };
    const audience = ask.mustChoose<Audience>({
      key: "who",
      label: "Who can reach it?",
      hint: unsure?.hint ?? `Today: ${peopleOf(openTo, owner)}.`,
      missing: "Choose who can reach it.",
      choices: [...choices, { value: "nobody" as const, text: "Nobody, close it" }].filter(
        ({ value }) => value !== openTo,
      ),
      refused: [
        { ...today, why: unsure?.why ?? "That is how it is today." },
        ...refused.filter(({ value }) => value !== openTo),
      ],
    });

    const closes = audience === "nobody";
    const from = peopleOf(openTo, owner);
    const people = peopleOf(audience, owner);
    const lost =
      closedTo(project, openTo) ??
      (closes && !canOpenAgain(world, address, to)
        ? `${address} is not an address that Atrium can open.`
        : undefined);
    const back = closes
      ? way("Open it again", "endpoint", { what: to, name: address, who: openTo })
      : way(openTo === "nobody" ? "Close it again" : "Put it back", "reach", {
          what: address,
          who: openTo,
        });
    return {
      project: found.project,
      things: [address],
      summary: closes ? `Close ${address}` : `Open ${address} to ${people}`,
      changes: [
        row("Address", address),
        row("Open to", unsure ? upper(people) : `From ${from} to ${people}`),
        row("The component", `${to} goes on running`),
      ],
      checks: [ok(`The privacy of ${found.project} allows it`)],
      warnings: [
        ...(unsure ? [] : narrows(address, openTo, audience, owner)),
        ...(audience === "internet" ? [openWarning(address)] : []),
      ],
      ...toTypeFor(audience, address),
      edit: write({ [path]: { ...specAt(world, path), openTo: audience } }),
      steps: [
        "The new rule is applied",
        closes ? `${address} stops answering` : `${address} answers`,
      ],
      done: {
        title: closes ? `${address} is closed` : `${address} is open to ${people}`,
        rows: [row("It leads to", to)],
      },
      stays: unsure ? `${address} stayed as it was` : `${address} stayed open to ${from}`,
      undo: lost ? { never: `You cannot undo this. ${lost}` } : back,
    };
  },
};
