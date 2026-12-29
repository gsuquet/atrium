import { addDays, dayInWords } from "./days.ts";
import type { Component, Description, Project, Resource } from "./description.ts";
import type { Document } from "./documents.ts";
import { costObstacle, type Obstacle, ok, type Path, rewritten, row, write } from "./path.ts";
import { noProject, way } from "./path-common.ts";
import { costAt } from "./places.ts";
import { list, peopleOf } from "./words.ts";
import type { World } from "./world.ts";

type Thing = Project | Component | Resource;

const isPart = (thing: Thing): thing is Component | Resource => "project" in thing;
const projectOf = (thing: Thing) => (isPart(thing) ? thing.project : thing.name);
const choiceOf = (thing: Thing) =>
  isPart(thing)
    ? { value: thing.name, text: thing.name, hint: `In ${thing.project}` }
    : { value: `project:${thing.name}`, text: `The project ${thing.name}` };

function partsOf(description: Description, thing: Thing): (Component | Resource)[] {
  if (isPart(thing)) return [thing];
  return [...description.components.values(), ...description.resources.values()].filter(
    ({ project, retired }) => project === thing.name && !retired,
  );
}

function losses({ description }: World, thing: Thing): string[] {
  const parts = partsOf(description, thing).map(({ name }) => name);
  const closing = [...description.endpoints.values()]
    .filter(({ to, openTo }) => openTo !== "nobody" && parts.includes(to))
    .map(({ name, openTo }) => `${name} stops for ${peopleOf(openTo)}.`);
  const failing = [...description.components.values()].filter(
    ({ name, uses, retired }) =>
      !retired && !parts.includes(name) && uses.some((used) => parts.includes(used)),
  );
  return [
    ...closing,
    ...(isPart(thing) || parts.length === 0
      ? []
      : [`${list(parts)} ${parts.length === 1 ? "stops" : "stop"}.`]),
    ...(failing.length > 0
      ? [
          `${list(failing.map(({ name }) => name))} ${failing.length === 1 ? "uses" : "use"} it, and will fail.`,
        ]
      : []),
  ];
}

function retirable(world: World): Thing[] {
  const { notRetired } = world.description.platform;
  return [
    ...world.components,
    ...world.resources,
    ...world.projects.filter(({ name }) => world.mayRetire(name)),
  ].filter((thing) => !notRetired.includes(projectOf(thing)));
}

function refusals(world: World): Map<string, string> {
  const { notRetired } = world.description.platform;
  const all = [...world.components, ...world.resources, ...world.projects];
  return new Map(
    all.flatMap((thing) => {
      const project = projectOf(thing);
      const { value } = choiceOf(thing);
      if (notRetired.includes(project)) {
        return [[value, `The platform does not let anyone retire ${project} from Atrium.`]];
      }
      return isPart(thing) || world.mayRetire(project)
        ? []
        : [[value, `Only ${thing.owner}, who owns ${project}, can retire it.`]];
    }),
  );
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
      text: [...new Set(refusals(world).values())].join(" "),
    };
  },
  plan(world, ask) {
    const things = retirable(world);
    const chosen = ask.mustChoose({
      key: "what",
      label: "What",
      hint: "You see what stops with it before anything happens.",
      missing: "Choose what you want to retire.",
      choices: things.map(choiceOf),
      refused: refusals(world),
    });
    const thing = things.find((one) => choiceOf(one).value === chosen);
    if (!thing) return undefined;

    const until = addDays(world.today, world.description.platform.retiredDays);
    const { name, path } = thing;
    const warnings = losses(world, thing);
    return {
      project: projectOf(thing),
      summary: `Retire ${isPart(thing) ? name : `the project ${name}`}`,
      changes: [
        row("Stops now", name),
        row("Its data", `Kept until ${dayInWords(until)}`),
        row("To change your mind", "One press, until then"),
      ],
      checks: [
        ok("A last copy is made first"),
        ...(warnings.length === 0 ? [ok("Nothing else uses it")] : []),
      ],
      warnings,
      edit: write({
        [path]: rewritten(world, path, { retired: { on: world.today, until, by: world.who } }),
      }),
      steps: ["A last copy is made", `${name} stops`],
      done: {
        title: `${name} is retired`,
        rows: [row("Data deleted after", dayInWords(until))],
      },
      stays: `${name} goes on running`,
      undo: way("Bring it back", "bring", { what: choiceOf(thing).value }),
    };
  },
};

function retiredThings(world: World): Thing[] {
  const { projects, components, resources } = world.description;
  return [
    ...[...projects.values()].filter(({ name }) => world.mayRetire(name)),
    ...[...components.values(), ...resources.values()].filter(
      ({ project }) => world.mayChange(project) && !projects.get(project)?.retired,
    ),
  ].filter(({ retired }) => retired && world.today <= retired.until);
}

function tooManyProjects(world: World, thing: Thing): Obstacle | undefined {
  if (isPart(thing)) return undefined;
  const limits = world.limitsOf(thing.owner);
  const active = [...world.description.projects.values()].filter(
    ({ owner, retired }) => owner === thing.owner && !retired,
  ).length;
  if (!limits || active < limits.projects) return undefined;
  return {
    title: "You have reached your limit",
    text: `You have ${active} of the ${limits.projects} projects you can have. Ask the people who run the platform for more.`,
  };
}

function withoutRetired(document: Document): Document {
  const { retired: _, ...rest } = document;
  return rest;
}

export const bring: Path = {
  name: "Bring it back",
  gives: "Everything as it was",
  group: "End",
  onlyAsUndo: true,
  missing: (world) =>
    retiredThings(world).length > 0
      ? undefined
      : { title: "Nothing is retired", text: "Or its data is not kept any more." },
  plan(world, ask) {
    const things = retiredThings(world);
    const chosen = ask.mustChoose({
      key: "what",
      label: "What",
      missing: "Choose what you want to bring back.",
      choices: things.map(choiceOf),
    });
    const thing = things.find((one) => choiceOf(one).value === chosen);
    if (!thing) return undefined;

    const { name, path } = thing;
    const { owner } = world.project(projectOf(thing));
    const parts = partsOf(world.description, thing);
    const cost = parts.reduce((sum, { runs, type }) => sum + costAt(world.place(runs), [type]), 0);
    const check = world.costCheck(owner, cost);
    return {
      project: projectOf(thing),
      summary: `Bring ${name} back`,
      changes: [row("Starts again", name), row("Its data", "As it was")],
      checks: [ok("Its data is still kept"), check],
      warnings: [],
      obstacle: tooManyProjects(world, thing) ?? costObstacle(check, owner, world.who),
      edit: write({ [path]: withoutRetired(world.documents.get(path) as Document) }),
      steps: ["Its data is connected again", `${name} starts`],
      done: { title: `${name} is back`, rows: [row("Its data", "All there")] },
      stays: `${name} stays retired`,
      undo: way("Retire it", "retire", { what: choiceOf(thing).value }),
    };
  },
};
