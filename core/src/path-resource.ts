import type { Ask } from "./ask.ts";
import {
  type Component,
  type Project,
  partPath,
  type ResourceType,
  resourceTypes,
} from "./description.ts";
import type { Document } from "./documents.ts";
import { costObstacle, ok, type Path, type Plan, rewritten, row, write } from "./path.ts";
import {
  askPlace,
  askProject,
  choicesOf,
  costOf,
  costRow,
  noProject,
  runsRow,
  suffixes,
  way,
} from "./path-common.ts";
import { whereItRuns } from "./places.ts";
import { list, lower, typeHints, typeNames } from "./words.ts";
import type { World } from "./world.ts";

const keepsData = (type: ResourceType) => type === "database" || type === "file-storage";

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
      rewritten(world, path, { uses: [...uses, resource] }),
    ]),
  );
}

function askUsers(ask: Ask, components: readonly Component[]): Component[] {
  const names = ask.several({
    key: "use",
    label: "Which components use it",
    choices: choicesOf(components),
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
    summary: `Connect ${names} to ${resource}`,
    changes: [row("Connects to", resource), row("Used by", names), costRow(0)],
    checks: [ok(`${resource} exists`)],
    warnings: [],
    edit: write(connected(world, users, resource)),
    steps: [`${names} starts again`, "Your components can reach it"],
    done: { title: `${names} can use ${resource}`, rows: [row("Connected to", names)] },
    stays: `${names} runs as before, without ${resource}`,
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
      label: "What do you need",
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
              { value: "new", text: "A new one", hint: "It gets its own data and its own backup." },
            ],
          })
        : "new";
    if (how !== "new") return connect(world, ask, project, how, components);

    const gigabytes = keepsData(type)
      ? ask.choice({
          key: "size",
          label: "Size",
          hint: "You can make it bigger later.",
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
    if ("title" in chosen) return chosen;

    const name = freeName(world, project.name, type);
    const names = list(users.map((one) => one.name)) || "Nothing yet";
    const cost = costOf(chosen, [type]);
    const check = world.costCheck(project.owner, cost);
    return {
      project: project.name,
      summary: `Add a ${lower(typeNames[type])} to ${project.name}`,
      changes: [
        row(`New ${lower(typeNames[type])}`, gigabytes ? `${name}, ${gigabytes} GB` : name),
        runsRow(chosen),
        row("Used by", names),
        row(chosen.place.previews ? "Previews and Live" : "Test and Live", "Separate data"),
        row("Backup", keepsData(type) ? "Every night" : "None, it can be made again"),
        costRow(cost),
      ],
      checks: [check],
      warnings: [],
      obstacle: costObstacle(check, project.owner, world.who),
      edit: write({
        [partPath(project.name, "resources", name)]: {
          type,
          ...(gigabytes ? { gigabytes: Number(gigabytes) } : {}),
          runs: chosen.place.id,
        },
        ...connected(world, users, name),
      }),
      steps: [`The ${lower(typeNames[type])} starts`, "Your components can reach it"],
      done: {
        title: `${name} is ready`,
        rows: [
          row("Connected to", names),
          ...(users.length > 0 ? [row("Password", "Given to them, you never see it")] : []),
        ],
      },
      stays: `The rest of ${project.name} goes on running`,
      undo: way("Retire it", "retire", { what: name }),
    };
  },
};
