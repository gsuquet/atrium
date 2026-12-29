import { addDays, dayInWords } from "./days.ts";
import type { Component, Endpoint, Project, Resource } from "./description.ts";
import { costsOf, projectsObstacle, wayBackFault } from "./limits.ts";
import { whoOwns } from "./owners.ts";
import { type Obstacle, ok, type Path, row, specAt, write } from "./path.ts";
import {
  canComeBack,
  connection,
  mistakeIn,
  noProject,
  refusedForMistakes,
  retireWay,
  versionOf,
  way,
} from "./path-common.ts";
import { closedTo, openWarning } from "./path-endpoint.ts";
import { costAt, keepsData } from "./places.ts";
import type { Way } from "./ports.ts";
import { unsettled } from "./what-runs.ts";
import { agree, euros, list, lower, monthly, peopleOf } from "./words.ts";
import type { World } from "./world.ts";

type Part = Component | Resource;
type Thing = Project | Part;

const isPart = (thing: Thing): thing is Part => "project" in thing;
const isComponent = (part: Part): part is Component => "uses" in part;
const projectOf = (thing: Thing) => (isPart(thing) ? thing.project : thing.name);
const choiceOf = (thing: Thing) =>
  isPart(thing)
    ? { value: thing.name, text: thing.name, hint: `In ${thing.project}` }
    : { value: `project:${thing.name}`, text: `The project ${thing.name}` };
const named = (thing: Thing) => (isPart(thing) ? thing.name : `the project ${thing.name}`);
const isKept = ({ type }: Part) => keepsData(type);
const namesIn = (parts: readonly { name: string }[]) => list(parts.map(({ name }) => name));

const allParts = ({ description }: World): Part[] => [
  ...description.components.values(),
  ...description.resources.values(),
];

const runningParts = (world: World, thing: Thing): Part[] =>
  isPart(thing)
    ? [thing]
    : allParts(world).filter(({ project, retired }) => project === thing.name && !retired);

const costOf = (world: World, parts: readonly Part[]) =>
  parts.reduce((sum, { runs, type }) => sum + costAt(world.place(runs), [type]), 0);

function costRow(world: World, parts: readonly Part[], day: string) {
  const later = costOf(world, parts.filter(isKept));
  const now = costOf(world, parts) - later;
  const told = [
    ...(now > 0 ? [`${monthly(now)} less${later > 0 ? " now" : ""}`] : []),
    ...(later > 0 ? [`${monthly(later)} less after ${day}`] : []),
  ];
  const [first = "Nothing changes", second] = told;
  return row("Cost", second ? `${first}, and ${lower(second)}` : first);
}

const openTo = ({ description }: World, parts: readonly Part[]): Endpoint[] =>
  [...description.endpoints.values()].filter(
    (one) => one.openTo !== "nobody" && parts.some(({ name }) => name === one.to),
  );

const componentsBeside = ({ description }: World, thing: Thing) =>
  [...description.components.values()].filter(({ project }) => project === projectOf(thing));

function leftAlone(world: World, thing: Thing, parts: readonly Part[]): string[] {
  const names = parts.map(({ name }) => name);
  const users = componentsBeside(world, thing).filter(
    ({ name, uses, retired }) =>
      !retired && !names.includes(name) && uses.some((used) => names.includes(used)),
  );
  return users.length > 0
    ? [`${namesIn(users)} ${agree(users, "uses", "use")} it, and will not reach it any more.`]
    : [];
}

function noWayBack(world: World, thing: Thing, parts: readonly Part[]): string[] {
  const project = world.project(projectOf(thing));
  const cost = costOf(
    world,
    parts.filter((part) => !isKept(part)),
  );
  const limited = wayBackFault(world, project.owner, { cost, projects: isPart(thing) ? 0 : 1 });
  const open = tooOpen(project, openTo(world, parts));
  return [
    ...(limited ? [limited] : []),
    ...(open ? [`You cannot bring it back as it is now: ${open.title}.`] : []),
  ];
}

function thingsOf(world: World, thing: Thing, parts: readonly Part[]): string[] {
  const names = parts.map(({ name }) => name);
  const used = componentsBeside(world, thing).flatMap(({ name, uses }) =>
    uses
      .filter((resource) => names.includes(name) || names.includes(resource))
      .map((resource) => connection(name, resource)),
  );
  return [
    choiceOf(thing).value,
    ...names,
    ...names.map(versionOf),
    ...used,
    ...[...world.description.endpoints.values()]
      .filter(({ to }) => names.includes(to))
      .map(({ name }) => name),
  ];
}

function warningsOf(world: World, thing: Thing, parts: readonly Part[]): string[] {
  const { owner } = world.project(projectOf(thing));
  const names = parts.map(({ name }) => name);
  const unsure = [...world.description.endpoints.values()].filter(
    (one) => one.openTo === "nobody" && names.includes(one.to) && unsettled(world.runs, one.name),
  );
  return [
    ...unsure.map(({ name }) => `${name} stops for whoever can still open it.`),
    ...openTo(world, parts).map((one) => `${one.name} stops for ${peopleOf(one.openTo, owner)}.`),
    ...leftAlone(world, thing, parts),
    ...noWayBack(world, thing, parts),
  ];
}

function goesOn(world: World, thing: Thing): Resource[] {
  if (!isPart(thing) || !isComponent(thing)) return [];
  return world.resources.filter(({ name }) => thing.uses.includes(name));
}

function dataRow(world: World, thing: Thing, parts: readonly Part[], until: string) {
  const kept = parts.filter(isKept);
  const before = isPart(thing)
    ? []
    : allParts(world).filter(
        (part) => part.project === thing.name && canComeBack(world, part) && isKept(part),
      );
  const told = [
    ...(kept.length > 0
      ? [`${namesIn(kept)} ${agree(kept, "is", "are")} kept until ${until}`]
      : []),
    ...before.map(
      ({ name, retired }) =>
        `${name} is retired already, and kept until ${dayInWords(retired?.until ?? world.today)}`,
    ),
    ...(parts.some(({ type }) => type === "queue") ? ["What waits in a queue can be lost"] : []),
  ];
  if (told.length > 0) return row("Its data", told.join(". "));
  return row(
    "Its data",
    goesOn(world, thing).some(isKept) ? "It stays where it is" : "It has none",
  );
}

const everything = (world: World): Thing[] => [
  ...world.components,
  ...world.resources,
  ...world.projects,
];

function whyNot(world: World, thing: Thing): string | undefined {
  const project = projectOf(thing);
  if (world.description.platform.notRetired.includes(project)) {
    return `The platform does not let anyone retire anything of ${project} from Atrium.`;
  }
  return isPart(thing) || world.mayRetire(project)
    ? undefined
    : `Only ${whoOwns(thing.owner, project)}, can retire it.`;
}

const refusals = (world: World) =>
  everything(world).flatMap((thing) => {
    const why = whyNot(world, thing);
    const { value, text } = choiceOf(thing);
    return why ? [{ value, text, why }] : [];
  });

const retirable = (world: World) => everything(world).filter((thing) => !whyNot(world, thing));

function found(things: readonly Thing[], chosen: string): Thing {
  const thing = things.find((one) => choiceOf(one).value === chosen);
  if (!thing) throw new Error(`Nothing is called ${chosen}`);
  return thing;
}

const isUnsure = (world: World, thing: Thing) =>
  unsettled(world.runs, choiceOf(thing).value) !== undefined;

export const retire: Path = {
  name: "Retire something",
  gives: "It stops, and its data is kept for a while",
  group: "End",
  readsRuns: true,
  missing(world) {
    const none = noProject(world);
    if (none || retirable(world).length > 0) return none;
    return (
      mistakeIn(world) ?? {
        title: "There is nothing you can retire",
        text: [...new Set(refusals(world).map(({ why }) => why))].join(" "),
      }
    );
  },
  plan(world, ask) {
    const things = retirable(world);
    const thing = found(
      things,
      ask.mustChoose({
        key: "what",
        label: "What",
        hint: "You see what stops with it before anything happens.",
        missing: "Choose what you want to retire.",
        choices: things.map(choiceOf),
        refused: [
          ...refusals(world),
          ...refusedForMistakes(world, (project) => `project:${project}`),
        ],
      }),
    );

    const until = addDays(world.today, world.description.platform.retiredDays);
    const day = dayInWords(until);
    const { name, path } = thing;
    const parts = runningParts(world, thing);
    const kept = parts.some(isKept);
    const beside = goesOn(world, thing);
    const warnings = warningsOf(world, thing, parts);
    return {
      project: projectOf(thing),
      things: thingsOf(world, thing, parts),
      summary: `Retire ${named(thing)}`,
      changes: [
        row("Stops now", isPart(thing) || parts.length === 0 ? name : namesIn(parts)),
        dataRow(world, thing, parts, day),
        ...(beside.length > 0 ? [row("Goes on running", namesIn(beside))] : []),
        row("To change your mind", `Bring it back until ${day}`),
        costRow(world, parts, day),
      ],
      checks: warnings.length === 0 ? [ok("Nothing else uses it")] : [],
      warnings,
      toType: name,
      edit: write({
        [path]: {
          ...specAt(world, path),
          retired: { since: world.today, until, by: world.who },
        },
      }),
      steps: [kept ? "Its data is put aside" : "The change is applied", `${name} stops`],
      done: {
        title: `${name} is retired`,
        rows: [row(kept ? "Its data is deleted after" : "It can come back until", day)],
      },
      stays: isUnsure(world, thing) ? `${name} stayed as it was` : `${name} went on running`,
      undo: way("Bring it back", "bring", { what: choiceOf(thing).value }),
    };
  },
};

const retiredThings = (world: World): Thing[] =>
  [
    ...[...world.description.projects.values()].filter(({ name }) => world.mayRetire(name)),
    ...allParts(world).filter(
      ({ project }) =>
        world.mayChange(project) && !world.description.projects.get(project)?.retired,
    ),
  ].filter((thing) => canComeBack(world, thing));

const faultOf = (world: World, thing: Thing) =>
  world.description.faults.find(({ project }) => project === projectOf(thing));

export interface Kept {
  thing: string;
  project: string;
  name: string;
  until: string;
  back: Way;
  first?: string;
}

export function keptUntil(world: World): Kept[] {
  const { projects } = world.description;
  const inside = allParts(world).filter(
    (part) =>
      world.mayRetire(part.project) &&
      projects.get(part.project)?.retired &&
      canComeBack(world, part),
  );
  return [...retiredThings(world), ...inside].map((thing) => {
    const project = projectOf(thing);
    const outer = isPart(thing) && projects.get(project)?.retired;
    return {
      thing: choiceOf(thing).value,
      project,
      name: named(thing),
      until: thing.retired?.until ?? world.today,
      back: way("Bring it back", "bring", {
        what: outer ? `project:${project}` : choiceOf(thing).value,
      }),
      ...(outer ? { first: `the project ${project}` } : {}),
    };
  });
}

function stillRetired(world: World, thing: Thing, parts: readonly Part[]): string[] {
  const used = parts.flatMap((part) => (isComponent(part) ? part.uses : []));
  const still = allParts(world).filter(
    ({ name, project, retired }) =>
      retired && (used.includes(name) || (!isPart(thing) && project === thing.name)),
  );
  const kept = still.filter((part) => canComeBack(world, part));
  const gone = still.filter((part) => !canComeBack(world, part));
  const it = agree(kept, "it", "them");
  return [
    ...(kept.length > 0
      ? [
          `${namesIn(kept)} ${agree(kept, "stays", "stay")} retired. Bring ${it} back too if you need ${it}.`,
        ]
      : []),
    ...(gone.length > 0
      ? [`${namesIn(gone)} ${agree(gone, "is", "are")} not kept any more, and cannot come back.`]
      : []),
  ];
}

function tooOpen(project: Project, opens: readonly Endpoint[]): Obstacle | undefined {
  const [first] = opens.flatMap((one) => {
    const why = closedTo(project, one.openTo);
    return why ? [{ name: one.name, why }] : [];
  });
  return (
    first && {
      title: `${first.name} would open to too many people`,
      text: `${first.why} Or close ${first.name} in Git first.`,
    }
  );
}

export const bring: Path = {
  name: "Bring it back",
  gives: "What you retired, as it was",
  group: "End",
  listedWhenPossible: true,
  readsRuns: true,
  missing(world) {
    const things = retiredThings(world);
    const [first] = things;
    if (!first) {
      return {
        title: "There is nothing to bring back",
        text: "Nothing is retired, or it is not kept any more.",
      };
    }
    const fault = faultOf(world, first);
    return things.every((thing) => faultOf(world, thing)) && fault
      ? {
          title: `A file of ${fault.project} has a mistake`,
          text: "Correct it in Git first.",
          detail: `${fault.path}: ${fault.text}`,
        }
      : undefined;
  },
  plan(world, ask) {
    const all = retiredThings(world);
    const things = all.filter((thing) => !faultOf(world, thing));
    const thing = found(
      things,
      ask.mustChoose({
        key: "what",
        label: "What",
        missing: "Choose what you want to bring back.",
        choices: things.map(choiceOf),
        refused: all.flatMap((one) => {
          const fault = faultOf(world, one);
          const { value, text } = choiceOf(one);
          return fault
            ? [{ value, text, why: `${fault.path} has a mistake. Correct it in Git first.` }]
            : [];
        }),
      }),
    );

    const { name, path } = thing;
    const project = world.project(projectOf(thing));
    const { owner } = project;
    const parts = runningParts(world, thing);
    const kept = parts.filter(isKept);
    const opens = openTo(world, parts);
    const cost = costOf(world, parts);
    const added = costOf(
      world,
      parts.filter((part) => !world.counts(part)),
    );
    const { check, obstacle } = costsOf(world, owner, added);
    const unsure = isUnsure(world, thing);
    const { retired: _, ...spec } = specAt(world, path);
    return {
      project: projectOf(thing),
      things: thingsOf(world, thing, parts),
      summary: `Bring ${named(thing)} back`,
      changes: [
        row(
          unsure ? "Runs" : "Starts again",
          isPart(thing) || parts.length === 0 ? name : namesIn(parts),
        ),
        ...(kept.length > 0 ? [row("Its data", `${namesIn(kept)}, as it was`)] : []),
        ...opens.map((one) => row("Opens again", `${one.name}, to ${peopleOf(one.openTo, owner)}`)),
        row(
          "Cost",
          unsure && cost > 0
            ? monthly(cost)
            : added > 0
              ? `${monthly(added)} more`
              : cost > 0
                ? "Nothing more"
                : euros(0),
        ),
      ],
      checks: [ok("It is still kept"), check],
      warnings: [
        ...opens.filter((one) => one.openTo === "internet").map((one) => openWarning(one.name)),
        ...stillRetired(world, thing, parts),
      ],
      obstacle:
        (isPart(thing) ? undefined : projectsObstacle(world, owner)) ??
        obstacle ??
        tooOpen(project, opens),
      ...(opens.some((one) => one.openTo === "internet") ? { toType: name } : {}),
      edit: write({ [path]: spec }),
      steps: [
        kept.length > 0 ? "Its data is connected again" : "The change is applied",
        `${name} starts`,
      ],
      done: {
        title: `${name} is back`,
        rows: kept.length > 0 ? [row("Its data", "All there")] : [],
      },
      stays: unsure ? `${name} stayed as it was` : `${name} stayed retired`,
      undo: retireWay(world, projectOf(thing), choiceOf(thing).value),
    };
  },
};
