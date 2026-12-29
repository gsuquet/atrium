import type { Component } from "./description.ts";
import { type Obstacle, ok, type Path, row } from "./path.ts";
import { choicesOf, componentNamed, noProject, way } from "./path-common.ts";
import type { Preview } from "./ports.ts";
import { repositoryOf, versionsOf, type World } from "./world.ts";

export const previewed = (world: World) =>
  world.components.filter(
    (component) => world.place(component.runs).previews && repositoryOf(component) !== undefined,
  );

function notReady({ checks, works, fits }: Preview): string | undefined {
  if (checks === "running") return "Its checks are still running.";
  if (checks === "failed") return "A check failed.";
  if (!works) return "Its preview does not work.";
  return fits ? undefined : "It does not fit with what is live now.";
}

const readyOf = (world: World, component: Component) =>
  versionsOf(world, component).previews.filter((preview) => !notReady(preview));

const waitingOf = (world: World, component: Component) =>
  versionsOf(world, component).previews.flatMap((preview) => {
    const why = notReady(preview);
    return why ? [{ name: preview.name, why }] : [];
  });

function repositoryNamed(component: Component): string {
  const repository = repositoryOf(component);
  if (!repository) throw new Error(`${component.name} has no repository`);
  return repository;
}

const needsVersions = (world: World): Obstacle | undefined =>
  previewed(world).length > 0 || world.components.length === 0
    ? undefined
    : {
        title: "Atrium cannot do this here yet",
        text: "It works for components that have a preview for each branch.",
      };

export const live: Path = {
  name: "Put it live",
  gives: "What works in a preview, for everybody",
  group: "Change",
  readsVersions: true,
  missing(world) {
    const none = noProject(world) ?? needsVersions(world);
    if (none) return none;
    const components = previewed(world);
    if (components.some((component) => readyOf(world, component).length > 0)) return undefined;
    const waiting = components.flatMap((component) => waitingOf(world, component));
    return {
      title: "Nothing is ready",
      text:
        waiting.map(({ name, why }) => `${name}: ${why}`).join(" ") ||
        "No preview is waiting to go live.",
    };
  },
  plan(world, ask) {
    const components = previewed(world);
    const component = componentNamed(
      world,
      ask.choice({
        key: "what",
        label: "Which component",
        choices: choicesOf(components.filter((one) => readyOf(world, one).length > 0)),
        refused: new Map(
          components.map((one) => [one.name, `No preview of ${one.name} is ready to go live.`]),
        ),
      }),
    );
    const ready = readyOf(world, component);
    const chosen = ask.choice({
      key: "version",
      label: "Which preview",
      choices: ready.map(({ name, note }) => ({ value: name, text: name, hint: note })),
      refused: new Map(waitingOf(world, component).map(({ name, why }) => [name, why])),
    });
    const preview = ready.find(({ name }) => name === chosen);
    if (!preview) throw new Error(`No preview is called ${chosen}`);
    const { live: now } = versionsOf(world, component);
    return {
      project: component.project,
      summary: `Put ${preview.name} live on ${component.name}`,
      changes: [
        row("Goes live", preview.name),
        row("On Live now", now?.name ?? "Nothing yet"),
        row("What is new", preview.note),
        row("Break", "None"),
      ],
      checks: [
        ok("Its preview works"),
        ok("Every check passed"),
        ok("It fits with what is live now"),
      ],
      warnings: [],
      edit: {
        kind: "live",
        repository: repositoryNamed(component),
        preview: preview.name,
        revision: preview.revision,
        ...(now ? { live: now.revision } : {}),
      },
      steps: ["The main branch is built", `${component.name} answers`],
      done: {
        title: `${preview.name} is live on ${component.name}`,
        rows: [row("Its preview", "Closed"), ...(now ? [row("Before", now.name)] : [])],
      },
      stays: now ? `Live still runs ${now.name}` : "Nothing is live yet",
      undo: now
        ? way(`Go back to ${now.name}`, "back", { what: component.name, version: now.revision })
        : { never: `Nothing was live before. You can retire ${component.name}.` },
    };
  },
};

export const back: Path = {
  name: "Go back a version",
  gives: "The version that ran before",
  group: "Change",
  readsVersions: true,
  missing(world) {
    const none = noProject(world) ?? needsVersions(world);
    if (none || goesBack(world).length > 0) return none;
    return {
      title: "There is no older version yet",
      text: "Nothing of yours has had two versions on Live.",
    };
  },
  plan(world, ask) {
    const component = componentNamed(
      world,
      ask.choice({
        key: "what",
        label: "Which component",
        choices: choicesOf(goesBack(world)),
        refused: new Map(
          previewed(world).map(({ name }) => [name, `${name} has had only one version on Live.`]),
        ),
      }),
    );
    const { live: now, older } = versionsOf(world, component);
    const chosen = ask.choice({
      key: "version",
      label: "To what was live before",
      choices: older.map(({ name, note, revision }) => ({
        value: revision,
        text: name,
        hint: note,
      })),
    });
    const version = older.find(({ revision }) => revision === chosen);
    if (!now || !version) throw new Error(`${component.name} has no version ${chosen}`);
    return {
      project: component.project,
      summary: `Take ${component.name} back to ${version.name}`,
      changes: [row("On Live", `From ${now.name} to ${version.name}`), row("Break", "None")],
      checks: [ok(`${version.name} still exists`)],
      warnings:
        component.uses.length > 0
          ? ["Its data stays as it is now. Going back does not undo changes to data."]
          : [],
      edit: {
        kind: "back",
        repository: repositoryNamed(component),
        revision: version.revision,
        live: now.revision,
      },
      steps: ["The main branch is built", `${component.name} answers`],
      done: {
        title: `${component.name} is back on ${version.name}`,
        rows: [row("Before", now.name)],
      },
      stays: `Live still runs ${now.name}`,
      undo: way(`Go back to ${now.name}`, "back", {
        what: component.name,
        version: now.revision,
      }),
    };
  },
};

function goesBack(world: World): Component[] {
  return previewed(world).filter((component) => {
    const { live: now, older } = versionsOf(world, component);
    return now !== undefined && older.length > 0;
  });
}
