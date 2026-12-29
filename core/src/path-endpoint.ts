import type { Audience, Component, Privacy } from "./description.ts";
import { partPath } from "./description.ts";
import type { Document } from "./documents.ts";
import { ok, type Path, row, write } from "./path.ts";
import { choicesOf, componentNamed, noProject, way } from "./path-common.ts";
import { audienceNames, peopleOf } from "./words.ts";
import type { World } from "./world.ts";

const allowed: Record<Privacy, readonly Audience[]> = {
  home: ["platform", "projects"],
  private: ["platform", "projects", "sign-in"],
  public: ["platform", "projects", "sign-in", "internet"],
};

export const audiencesFor = (privacy: Privacy) =>
  allowed[privacy].map((value) => ({ value, text: audienceNames[value] }));

export const openWarning = "Anyone in the world will be able to open it, without signing in.";

const answering = (world: World) =>
  world.components.filter(({ type }) => type === "web-app" || type === "service");

const isAddress = (value: string) =>
  value.length <= 253 &&
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(value);

function closedHere(world: World, address: string, component: Component): boolean {
  const found = world.description.endpoints.get(address);
  return found?.project === component.project && found.openTo === "nobody";
}

function addressFault(world: World, address: string, component: Component): string | undefined {
  const { domains } = world.description.platform;
  if (!isAddress(address)) {
    return `Write a full address, for example ${component.name}.${domains[0]}.`;
  }
  if (!domains.some((domain) => address === domain || address.endsWith(`.${domain}`))) {
    return `Atrium can only open addresses under ${domains.join(" or ")}.`;
  }
  const taken = world.description.taken.has(`endpoint ${address}`);
  return taken && !closedHere(world, address, component)
    ? `${address} is taken. Choose another address.`
    : undefined;
}

export const endpoint: Path = {
  name: "Open an endpoint",
  gives: "An address others can use",
  group: "Create",
  missing(world) {
    const none = noProject(world);
    if (none) return none;
    if (answering(world).length === 0) {
      return {
        title: "First, add a component",
        text: "An address needs something that answers: a web app or a service.",
        way: way("Add a component", "component"),
      };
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
      ask.choice({
        key: "what",
        label: "To which component",
        choices: choicesOf(answering(world)),
      }),
    );
    const { privacy } = world.project(component.project);
    const audience = ask.choice({
      key: "who",
      label: "Who can reach it",
      hint:
        privacy === "home"
          ? "This project stays at home, so it cannot open to the internet."
          : "Its own project can always reach it.",
      choices: audiencesFor(privacy),
      refused: new Map([
        ["internet", `${component.project} is not public, so it cannot open to everyone.`],
        ["sign-in", `${component.project} stays at home, so it cannot open to the internet.`],
      ]),
    });
    const [domain] = world.description.platform.domains;
    const address = ask.text({
      key: "name",
      label: "Address",
      hint: "Atrium wrote this one. You can change it.",
      initial: `${component.name}.${privacy === "home" ? "home." : ""}${domain}`,
      check: (value) => addressFault(world, value, component),
    });

    const path = partPath(component.project, "endpoints", address);
    const before = world.documents.get(path) as Document | undefined;
    return {
      project: component.project,
      summary: `Open ${component.name} to ${peopleOf(audience)}`,
      changes: [
        row("New address", address),
        row("Leads to", component.name),
        row("Open to", audienceNames[audience]),
      ],
      checks: [ok("The address is free"), ok(`The privacy of ${component.project} allows it`)],
      warnings: audience === "internet" ? [openWarning] : [],
      edit: write({ [path]: { ...before, to: component.name, "open-to": audience } }),
      steps: ["The certificate is made", `${address} answers`],
      done: {
        title: `${address} is open`,
        rows: [row("Open to", audienceNames[audience]), row("Certificate", "Renews by itself")],
      },
      stays: `${component.name} goes on running, without the new address`,
      undo: way("Close it again", "reach", { what: address, who: "nobody" }),
    };
  },
};

export const reach: Path = {
  name: "Change who can reach it",
  gives: "An address open to other people, or closed",
  group: "Change",
  missing(world) {
    const none = noProject(world);
    if (none || world.endpoints.length > 0) return none;
    return {
      title: "No address is open",
      text: "Only its own project can reach what you have.",
      way: way("Open an endpoint", "endpoint"),
    };
  },
  plan(world, ask) {
    const address = ask.choice({
      key: "what",
      label: "Which address",
      choices: world.endpoints.map(({ name }) => ({ value: name, text: name })),
    });
    const found = world.endpoints.find(({ name }) => name === address);
    if (!found) throw new Error(`No endpoint is called ${address}`);
    const { privacy } = world.project(found.project);
    const audience = ask.mustChoose({
      key: "who",
      label: "Who can reach it",
      hint: `Today: ${peopleOf(found.openTo)}.`,
      missing: "Choose who can reach it.",
      choices: [
        ...audiencesFor(privacy),
        { value: "nobody" as const, text: audienceNames.nobody },
      ].filter(({ value }) => value !== found.openTo),
      refused: new Map([
        ["internet", `${found.project} is not public, so it cannot open to everyone.`],
        ["sign-in", `${found.project} stays at home, so it cannot open to the internet.`],
        [found.openTo, "Choose something else than today."],
      ]),
    });
    if (!audience) return undefined;

    const closes = audience === "nobody";
    const before = world.documents.get(found.path) as Document;
    const back = closes
      ? way("Open it again", "endpoint", { what: found.to, name: address, who: found.openTo })
      : way("Put it back", "reach", { what: address, who: found.openTo });
    const warning = closes
      ? `${address} stops working for ${peopleOf(found.openTo)}.`
      : audience === "internet" && openWarning;
    return {
      project: found.project,
      summary: closes ? `Close ${address}` : `Open ${address} to ${peopleOf(audience)}`,
      changes: [
        row("Address", address),
        row("Open to", `From ${peopleOf(found.openTo)} to ${peopleOf(audience)}`),
        row("The component", "Goes on running"),
      ],
      checks: [ok("You can change it again later")],
      warnings: warning ? [warning] : [],
      edit: write({ [found.path]: { ...before, "open-to": audience } }),
      steps: [
        "The new rule is applied",
        closes ? `${address} stops answering` : `${address} answers`,
      ],
      done: {
        title: closes ? `${address} is closed` : `${address} is open to ${peopleOf(audience)}`,
        rows: [row("It leads to", found.to)],
      },
      stays: `${address} stays open to ${peopleOf(found.openTo)}`,
      undo: back,
    };
  },
};
