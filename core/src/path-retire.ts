import { addDays, dayInWords } from "./days.ts";
import type { Component, Endpoint, Project, Resource } from "./description.ts";
import { costsOf, projectsObstacle } from "./limits.ts";
import { documentAt, ok, type Path, row, write } from "./path.ts";
import { canComeBack, keepsData, noProject, retireWay, way } from "./path-common.ts";
import { openWarning } from "./path-endpoint.ts";
import { costAt } from "./places.ts";
import { agree, euros, list, monthly, peopleOf } from "./words.ts";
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

const openTo = ({ description }: World, parts: readonly Part[]): Endpoint[] =>
  [...description.endpoints.values()].filter(
    (one) => one.openTo !== "nobody" && parts.some(({ name }) => name === one.to),
  );

function leftAlone(world: World, parts: readonly Part[]): string[] {
  const names = parts.map(({ name }) => name);
  const users = [...world.description.components.values()].filter(
    ({ name, uses, retired }) =>
      !retired && !names.includes(name) && uses.some((used) => names.includes(used)),
  );
  const known = users.filter(({ project }) => world.mayLook(project));
  return [
    ...(known.length > 0
      ? [`${namesIn(known)} ${agree(known, "uses", "use")} it, and will not reach it any more.`]
      : []),
    ...(known.length < users.length
      ? ["Something in a project you cannot see uses it, and will not reach it any more."]
      : []),
  ];
}

function warningsOf(world: World, thing: Thing, parts: readonly Part[]): string[] {
  const { owner } = world.project(projectOf(thing));
  return [
    ...openTo(world, parts).map((one) => `${one.name} stops for ${peopleOf(one.openTo, owner)}.`),
    ...(isPart(thing) || parts.length === 0
      ? []
      : [`${namesIn(parts)} ${agree(parts, "stops", "stop")}.`]),
    ...leftAlone(world, parts),
  ];
}

function goesOn(world: World, thing: Thing): Resource[] {
  if (!isPart(thing) || !isComponent(thing)) return [];
  return world.resources.filter(
    ({ name, project }) => project === thing.project && thing.uses.includes(name),
  );
}

function dataRow(world: World, parts: readonly Part[], until: string) {
  const kept = parts.filter(({ type }) => keepsData(type));
  if (kept.length > 0) {
    return row("Its data", `${namesIn(kept)} ${agree(kept, "is", "are")} kept until ${until}`);
  }
  const stored = parts.some((part) => goesOn(world, part).some(({ type }) => keepsData(type)));
  return row("Its data", stored ? "It stays where it is" : "It has none");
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
    : `Only ${thing.owner}, who owns ${project}, can retire it.`;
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

export const retire: Path = {
  name: "Retire something",
  gives: "It stops, and its data is kept for a while",
  group: "End",
  missing(world) {
    const none = noProject(world);
    if (none || retirable(world).length > 0) return none;
    return {
      title: "There is nothing you can retire",
      text: [...new Set(refusals(world).map(({ why }) => why))].join(" "),
    };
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
        refused: refusals(world),
      }),
    );

    const until = addDays(world.today, world.description.platform.retiredDays);
    const day = dayInWords(until);
    const { name, path } = thing;
    const parts = runningParts(world, thing);
    const kept = parts.some(({ type }) => keepsData(type));
    const beside = goesOn(world, thing);
    const cost = costOf(world, parts);
    const warnings = warningsOf(world, thing, parts);
    return {
      project: projectOf(thing),
      summary: `Retire ${named(thing)}`,
      changes: [
        row("Stops now", isPart(thing) || parts.length === 0 ? name : namesIn(parts)),
        dataRow(world, parts, day),
        ...(beside.length > 0 ? [row("Goes on running", namesIn(beside))] : []),
        row("To change your mind", `Bring it back until ${day}`),
        row("Cost", cost > 0 ? `${monthly(cost)} less` : "Nothing changes"),
      ],
      checks: warnings.length === 0 ? [ok("Nothing else uses it")] : [],
      warnings,
      toType: name,
      edit: write({
        [path]: {
          ...documentAt(world, path),
          retired: { on: world.today, until, by: world.who },
        },
      }),
      steps: [kept ? "Its data is put aside" : "Its place is freed", `${name} stops`],
      done: {
        title: `${name} is retired`,
        rows: [row(kept ? "Its data is deleted after" : "It can come back until", day)],
      },
      stays: `${name} goes on running`,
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

export const keptUntil = (world: World) =>
  retiredThings(world).map((thing) => ({
    project: projectOf(thing),
    name: named(thing),
    what: choiceOf(thing).value,
    until: thing.retired?.until ?? world.today,
  }));

function stillRetired(world: World, thing: Thing, parts: readonly Part[]): string[] {
  const { resources } = world.description;
  const used = parts
    .flatMap((part) => (isComponent(part) ? part.uses : []))
    .filter((name) => resources.get(name)?.retired);
  const own = isPart(thing)
    ? []
    : allParts(world)
        .filter(({ project, retired }) => project === thing.name && retired)
        .map(({ name }) => name);
  const names = [...new Set([...used, ...own])];
  return names.length > 0
    ? [
        `${list(names)} ${agree(names, "stays", "stay")} retired. Bring ${agree(names, "it", "them")} back too if you need ${agree(names, "it", "them")}.`,
      ]
    : [];
}

export const bring: Path = {
  name: "Bring it back",
  gives: "What you retired, as it was",
  group: "End",
  listedWhenPossible: true,
  missing(world) {
    const things = retiredThings(world);
    const [first] = things;
    if (!first) {
      return { title: "Nothing is retired", text: "Or it is not kept any more." };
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
    const { owner } = world.project(projectOf(thing));
    const parts = runningParts(world, thing);
    const kept = parts.filter(({ type }) => keepsData(type));
    const opens = openTo(world, parts);
    const cost = costOf(world, parts);
    const { check, obstacle } = costsOf(world, owner, cost);
    const { retired: _, ...document } = documentAt(world, path);
    return {
      project: projectOf(thing),
      summary: `Bring ${named(thing)} back`,
      changes: [
        row("Starts again", isPart(thing) || parts.length === 0 ? name : namesIn(parts)),
        ...(kept.length > 0 ? [row("Its data", `${namesIn(kept)}, as it was`)] : []),
        ...opens.map((one) => row("Opens again", `${one.name}, to ${peopleOf(one.openTo, owner)}`)),
        row("Cost", cost > 0 ? `${monthly(cost)} more` : euros(0)),
      ],
      checks: [ok("It is still kept"), check],
      warnings: [
        ...opens.filter((one) => one.openTo === "internet").map((one) => openWarning(one.name)),
        ...stillRetired(world, thing, parts),
      ],
      obstacle: (isPart(thing) ? undefined : projectsObstacle(world, owner)) ?? obstacle,
      edit: write({ [path]: document }),
      steps: [
        kept.length > 0 ? "Its data is connected again" : "Its place is prepared",
        `${name} starts`,
      ],
      done: {
        title: `${name} is back`,
        rows: kept.length > 0 ? [row("Its data", "All there")] : [],
      },
      stays: `${name} stays retired`,
      undo: retireWay(world, projectOf(thing), choiceOf(thing).value),
    };
  },
};
