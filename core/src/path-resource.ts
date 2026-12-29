import type { Ask } from "./ask.ts";
import { type Component, type Project, type ResourceType, resourceTypes } from "./description.ts";
import type { Document } from "./documents.ts";
import { partPath } from "./files.ts";
import { costsOf } from "./limits.ts";
import { isObstacle, ok, type Path, type Plan, row, specAt, write } from "./path.ts";
import {
  askPlace,
  askProject,
  backupOf,
  connection,
  costRow,
  keepsData,
  namesOf,
  noProject,
  retireWay,
  runsRow,
  suffixes,
} from "./path-common.ts";
import { whereItRuns } from "./places.ts";
import { agree, list, lower, typeHints, typeNames } from "./words.ts";
import type { World } from "./world.ts";

function freeName(world: World, project: string, type: ResourceType): string {
  const first = `${project}-${suffixes[type]}`;
  let name = first;
  for (let number = 2; world.description.taken.has(name); number += 1) name = `${first}-${number}`;
  return name;
}

function connected(world: World, components: readonly Component[], resource: string) {
  return Object.fromEntries(
    components.map(({ path, uses }): [string, Document] => [
      path,
      { ...specAt(world, path), uses: [...uses, resource] },
    ]),
  );
}

const restartRows = (users: readonly Component[]) => {
  const names = list(users.map(({ name }) => name));
  return [row("Used by", names), row("Starts again", `${names}, once`)];
};

function askUsers(ask: Ask, components: readonly Component[]): Component[] {
  const names = ask.several({
    key: "use",
    label: "Which components use it?",
    choices: namesOf(components),
    missing: "Choose at least one component.",
  });
  return components.filter(({ name }) => names.includes(name));
}

function connect(
  world: World,
  ask: Ask,
  project: Project,
  resource: string,
  all: Component[],
): Plan {
  const users = askUsers(
    ask,
    all.filter(({ uses }) => !uses.includes(resource)),
  );
  const names = list(users.map(({ name }) => name));
  return {
    project: project.name,
    things: users.map((user) => connection(user.name, resource)),
    summary: `Connect ${names} to ${resource}`,
    changes: [row("Connects to", resource), ...restartRows(users), costRow(0)],
    checks: [ok(`${resource} exists`)],
    warnings: [],
    edit: write(connected(world, users, resource)),
    steps: [`${names} ${agree(users, "starts", "start")} again`, `${resource} answers`],
    done: { title: `${names} can use ${resource}`, rows: [row("Connected to", names)] },
    stays: `${names} ${agree(users, "runs", "run")} as before, without ${resource}`,
    undo: { never: "Atrium cannot disconnect it yet. You can do it in Git." },
  };
}

export const resource: Path = {
  name: "Add a resource",
  gives: "Storage your components can use",
  group: "Create",
  missing: noProject,
  plan(world, ask) {
    const project = askProject(world, ask);
    const components = world.components.filter((one) => one.project === project.name);
    const type = ask.choice({
      key: "what",
      label: "What do you need?",
      choices: resourceTypes.map((value) => ({
        value,
        text: typeNames[value],
        hint: typeHints[value],
      })),
    });
    const existing = world.resources.filter(
      (one) =>
        one.project === project.name &&
        one.type === type &&
        components.some(({ uses }) => !uses.includes(one.name)),
    );
    const how =
      existing.length > 0
        ? ask.choice({
            key: "how",
            label: "A new one, or the one you have?",
            choices: [
              ...existing.map(({ name }) => ({
                value: name,
                text: `Use ${name}`,
                hint: "It costs nothing more.",
              })),
              { value: "new", text: "A new one", hint: "It gets its own data." },
            ],
          })
        : "new";
    if (how !== "new") return connect(world, ask, project, how, components);

    const gigabytes = keepsData(type)
      ? ask.choice({
          key: "size",
          label: "Size",
          hint: "The cost shown here does not count it yet.",
          choices: ["1", "5", "20"].map((value) => ({ value, text: `${value} GB` })),
        })
      : undefined;
    const users = components.length > 0 ? askUsers(ask, components) : [];
    const chosen = askPlace(
      whereItRuns(world.description.platform, {
        types: [type],
        stayHome: project.privacy === "home",
        beside: { place: project.runs, project: project.name },
      }),
      ask,
    );
    if (isObstacle(chosen)) return chosen;

    const name = freeName(world, project.name, type);
    const names = list(users.map((one) => one.name)) || "Nothing yet";
    const { place, cost } = chosen;
    const { check, obstacle } = costsOf(world, project.owner, cost);
    return {
      project: project.name,
      things: [name],
      summary: `Add ${name} to ${project.name}`,
      changes: [
        row(`New ${lower(typeNames[type])}`, gigabytes ? `${name}, ${gigabytes} GB` : name),
        runsRow(chosen),
        ...(users.length > 0 ? restartRows(users) : [row("Used by", names)]),
        row(place.previews ? "Previews and Live" : "Test and Live", "Separate data"),
        row(
          "Backup",
          keepsData(type)
            ? backupOf(place)
            : type === "queue"
              ? "None. What waits in it can be lost"
              : "None. It can be lost",
        ),
        costRow(cost),
      ],
      checks: [check],
      warnings: [],
      obstacle,
      edit: write({
        [partPath(project.name, "resources", name)]: {
          type,
          ...(gigabytes ? { gigabytes: Number(gigabytes) } : {}),
          runs: place.id,
        },
        ...connected(world, users, name),
      }),
      steps: [`The ${lower(typeNames[type])} starts`, `${name} is ready`],
      done: {
        title: `${name} is ready`,
        rows: [row("Connected to", names)],
      },
      stays: `The rest of ${project.name} goes on running`,
      undo: retireWay(world, project.name, name),
    };
  },
};
