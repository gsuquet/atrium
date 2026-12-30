import type { Ask } from "./ask.ts";
import type { Privacy } from "./description.ts";
import { projectPath } from "./files.ts";
import { projectsObstacle } from "./limits.ts";
import { called, calledFirst } from "./owners.ts";
import { isObstacle, ok, type Path, row, write } from "./path.ts";
import {
  askPlace,
  namesOf,
  projectThing,
  retireWay,
  runsRow,
  takenProject,
} from "./path-common.ts";
import { whereItRuns } from "./places.ts";
import { euros, nameFault, onPlace, privacyNames } from "./words.ts";
import type { World } from "./world.ts";

const hasNoRoom = (world: World) => (owner: string) => projectsObstacle(world, owner);

function askOwner(world: World, ask: Ask): string {
  const noRoom = hasNoRoom(world);
  const { who, owners } = world;
  if (owners.length === 1) return who;
  const nameOf = (owner: string) => (owner === who ? "Me" : calledFirst(owner));
  return ask.choice({
    key: "owner",
    label: "Whose is it?",
    choices: owners
      .filter((owner) => !noRoom(owner))
      .map((owner) => ({
        value: owner,
        text: nameOf(owner),
        ...(owner === who ? {} : { hint: "Everyone in the group can change it and retire it." }),
      })),
    refused: owners.flatMap((owner) => {
      const obstacle = noRoom(owner);
      return obstacle
        ? [{ value: owner, text: nameOf(owner), why: `${obstacle.title}. ${obstacle.text}` }]
        : [];
    }),
  });
}

type Audience = "me" | "people" | "everyone";

function privacyOf(audience: Audience, home: boolean): Privacy {
  if (audience === "everyone") return "public";
  return home ? "home" : "private";
}

function firstComponentCost({ description }: World, place: string): number {
  const offers = [...description.componentTypes.values()].map((type) => type.offers.get(place));
  return offers.find((offer) => offer !== undefined)?.cost ?? 0;
}

const priceOf = (cost: number) =>
  cost > 0
    ? `€0 while it is empty, about ${euros(cost)} a month with a first component`
    : "€0 while it is empty";

export const project: Path = {
  name: "Start a project",
  gives: "An empty project, ready for its first component",
  group: "Create",
  missing: (world) =>
    world.owners.every(hasNoRoom(world)) ? projectsObstacle(world, world.who) : undefined,
  plan(world, ask) {
    const name = ask.text({
      key: "name",
      label: "Name",
      hint: "Small letters, numbers and dashes, for example garden.",
      check: (value) => nameFault(value, "garden", (one) => takenProject(world, one)),
    });
    const owner = askOwner(world, ask);
    const yours = owner === world.who;
    const audience = ask.choice<Audience>({
      key: "audience",
      label: "Who can open it?",
      initial: "people",
      choices: [
        {
          value: "me",
          text: yours ? "Only me" : "Only the group",
          hint: "Nobody else is in the project.",
        },
        {
          value: "people",
          text: "People I choose",
          hint: "They sign in. You add them in Git, as members, or a whole group.",
        },
        {
          value: "everyone",
          text: "Everyone",
          hint: "Some of it can be open to the whole internet.",
        },
      ],
    });
    const need = ask.choice({
      key: "need",
      label: "Does it need to talk to something?",
      choices: [
        { value: "nothing", text: "No" },
        ...(world.projects.length > 0
          ? [{ value: "project", text: "One of my projects" } as const]
          : []),
        {
          value: "devices",
          text: "Devices at home",
          hint: "Such as lights, sensors or a printer.",
        },
      ],
    });
    const other =
      need === "project"
        ? world.project(
            ask.choice({ key: "with", label: "Which project?", choices: namesOf(world.projects) }),
          )
        : undefined;
    const home =
      audience !== "everyone" &&
      ask.choice({
        key: "home",
        label: "Keep everything at home?",
        choices: [
          { value: "no", text: "No" },
          {
            value: "yes",
            text: "Yes",
            hint: "Its data never leaves your home, and it opens only there.",
          },
        ],
      }) === "yes";
    const chosen = askPlace(
      whereItRuns(world.description.platform, {
        types: [],
        extra: ({ id }) => firstComponentCost(world, id),
        stayHome: home,
        devices: need === "devices",
        onlyMe: yours && audience === "me",
        ...(other ? { beside: { place: other.runs, project: other.name } } : {}),
      }),
      ask,
      priceOf,
    );
    if (isObstacle(chosen)) return chosen;

    const { place, cost } = chosen;
    const privacy = privacyOf(audience, home);
    const limits = world.limitsOf(owner);
    return {
      project: name,
      things: [projectThing(name)],
      summary: `Start a project called ${name}`,
      changes: [
        row("New project", name),
        ...(yours ? [] : [row("Owner", calledFirst(owner))]),
        runsRow(chosen),
        row("Privacy", privacyNames[privacy]),
        row(
          "Has",
          place.previews
            ? "A preview for each branch, and Live"
            : "Test. Atrium cannot put it live there yet",
        ),
        row("Cost", priceOf(cost)),
      ],
      checks: [
        ok("The name is free"),
        ...(limits
          ? [
              ok(
                `It is project ${world.owned(owner) + 1} of the ${limits.projects} ${yours ? "you" : called(owner)} can have`,
              ),
            ]
          : []),
      ],
      warnings:
        audience === "everyone" && place.home
          ? ["Everyone can open it, but only while the internet at your home works."]
          : [],
      edit: write({
        [projectPath(name)]: { owner, members: {}, privacy, runs: place.id },
      }),
      steps: [`Its space ${onPlace(place)} is prepared`, `${name} is ready`],
      done: {
        title: `${name} is ready`,
        rows: [
          runsRow(chosen),
          row("Who can open it", "Nobody yet. Open an endpoint to choose who"),
        ],
      },
      stays: `Nothing of ${name} started`,
      undo: retireWay(world, name, projectThing(name)),
    };
  },
};
