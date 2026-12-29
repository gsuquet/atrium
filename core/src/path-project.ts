import type { Privacy } from "./description.ts";
import { projectPath } from "./files.ts";
import { projectsObstacle } from "./limits.ts";
import { isObstacle, ok, type Path, row, write } from "./path.ts";
import { askPlace, namesOf, retireWay, runsRow, takenProject } from "./path-common.ts";
import { whereItRuns } from "./places.ts";
import { euros, nameFault, onPlace, privacyNames } from "./words.ts";

type Audience = "me" | "people" | "everyone";

function privacyOf(audience: Audience, home: boolean): Privacy {
  if (audience === "everyone") return "public";
  return home ? "home" : "private";
}

const priceOf = (cost: number) =>
  cost > 0
    ? `€0 while it is empty, about ${euros(cost)} a month with a first component`
    : "€0 while it is empty";

export const project: Path = {
  name: "Start a project",
  gives: "An empty project, ready for its first component",
  group: "Create",
  missing: (world) => projectsObstacle(world, world.who),
  plan(world, ask) {
    const name = ask.text({
      key: "name",
      label: "Name",
      hint: "Small letters, numbers and dashes, for example garden.",
      check: (value) => nameFault(value, "garden", (one) => takenProject(world, one)),
    });
    const audience = ask.choice<Audience>({
      key: "audience",
      label: "Who can open it?",
      initial: "people",
      choices: [
        { value: "me", text: "Only me", hint: "Nobody else is in the project." },
        {
          value: "people",
          text: "People I choose",
          hint: "They sign in. You add them in Git, as members.",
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
        likely: ["web-app"],
        stayHome: home,
        devices: need === "devices",
        onlyMe: audience === "me",
        ...(other ? { beside: { place: other.runs, project: other.name } } : {}),
      }),
      ask,
      priceOf,
    );
    if (isObstacle(chosen)) return chosen;

    const { place, cost } = chosen;
    const privacy = privacyOf(audience, home);
    const limits = world.limitsOf(world.who);
    return {
      project: name,
      things: [`project:${name}`],
      summary: `Start a project called ${name}`,
      changes: [
        row("New project", name),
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
                `It is project ${world.owned(world.who) + 1} of the ${limits.projects} you can have`,
              ),
            ]
          : []),
      ],
      warnings:
        audience === "everyone" && place.home
          ? ["Everyone can open it, but only while the internet at your home works."]
          : [],
      edit: write({
        [projectPath(name)]: { owner: world.who, members: {}, privacy, runs: place.id },
      }),
      steps: [`Its space ${onPlace(place)} is prepared`, `${name} is ready`],
      done: {
        title: `${name} is ready`,
        rows: [
          runsRow(chosen),
          row("Who can open it", "Nobody yet. Open an endpoint to choose who"),
        ],
      },
      stays: `Nothing of ${name} runs yet`,
      undo: retireWay(world, name, `project:${name}`),
    };
  },
};
