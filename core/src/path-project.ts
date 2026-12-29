import type { Privacy } from "./description.ts";
import { projectPath } from "./description.ts";
import { type Obstacle, ok, type Path, row, write } from "./path.ts";
import { askPlace, runsRow, way } from "./path-common.ts";
import { costAt, whereItRuns } from "./places.ts";
import { nameFault, onPlace, privacyNames } from "./words.ts";
import type { World } from "./world.ts";

function privacyOf(audience: string, home: boolean): Privacy {
  if (audience === "everyone") return "public";
  return home ? "home" : "private";
}

const whoOpens: Record<string, string> = {
  me: "Only you",
  people: "You, and the people you invite",
  everyone: "Everyone, once something runs",
};

const owned = (world: World) =>
  [...world.description.projects.values()].filter(
    ({ owner, retired }) => owner === world.who && !retired,
  ).length;

function tooMany(world: World): Obstacle | undefined {
  const limits = world.limitsOf(world.who);
  if (!limits || owned(world) < limits.projects) return undefined;
  return {
    title: "You have reached your limit",
    text: `You have ${owned(world)} of the ${limits.projects} projects you can have. Ask the people who run the platform for more.`,
  };
}

export const project: Path = {
  name: "Start a project",
  gives: "An empty project, ready for its first component",
  group: "Create",
  missing: tooMany,
  plan(world, ask) {
    const { platform, taken } = world.description;
    const name = ask.text({
      key: "name",
      label: "Name",
      hint: "Small letters, numbers and dashes, for example garden.",
      check: (value) => nameFault(value, "garden", (one) => taken.has(`project ${one}`)),
    });
    const audience = ask.choice({
      key: "audience",
      label: "Who can open it",
      initial: "people",
      choices: [
        {
          value: "me",
          text: "Only me",
          hint: "Nobody else can open it, until you invite someone.",
        },
        { value: "people", text: "People I choose", hint: "They sign in, from anywhere." },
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
            ask.choice({
              key: "with",
              label: "Which project",
              choices: world.projects.map((one) => ({ value: one.name, text: one.name })),
            }),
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
      whereItRuns(platform, {
        types: [],
        likely: ["web-app"],
        stayHome: home,
        devices: need === "devices",
        onlyMe: audience === "me",
        ...(other ? { beside: { place: other.runs, project: other.name } } : {}),
      }),
      ask,
    );
    if ("title" in chosen) return chosen;

    const { place } = chosen;
    const privacy = privacyOf(audience, home);
    const later = costAt(place, ["web-app"]);
    const limits = world.limitsOf(world.who);
    return {
      project: name,
      summary: `Start a project called ${name}`,
      changes: [
        row("New project", name),
        runsRow(chosen),
        row("Privacy", privacyNames[privacy]),
        row("Has", place.previews ? "A preview for each branch, and Live" : "Test and Live"),
        row(
          "Cost",
          later > 0
            ? `€0 while it is empty, about €${later} a month with a first component`
            : "€0 while it is empty",
        ),
      ],
      checks: [
        ok("The name is free"),
        ...(limits
          ? [ok(`${owned(world) + 1} of the ${limits.projects} projects you can have`)]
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
        rows: [runsRow(chosen), row("Who can open it", whoOpens[audience] ?? "")],
      },
      stays: "Nothing else changed",
      undo: way("Retire it", "retire", { what: `project:${name}` }),
    };
  },
};
