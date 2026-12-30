import type { Component } from "./description.ts";
import { type Obstacle, ok, type Path, row } from "./path.ts";
import { componentNamed, mistakeIn, namesOf, noProject, versionOf, way } from "./path-common.ts";
import type { Preview, Undo, Version } from "./ports.ts";
import { onLive } from "./what-runs.ts";
import { agree, list } from "./words.ts";
import {
  claimsOn,
  goesLive,
  repositoryOf,
  runsNow,
  sharing,
  versionsOf,
  type World,
  whyClosed,
} from "./world.ts";

const sharesWithOthers = (world: World, component: Component) =>
  claimsOn(world, repositoryOf(component)).some(
    (claim) => runsNow(world, claim) && !world.mayChange(claim.project),
  );

export const previewed = (world: World) =>
  world.components.filter(
    (component) => goesLive(world, component) && !sharesWithOthers(world, component),
  );

function whyNoVersions(world: World, component: Component): string | undefined {
  const { name } = component;
  if (!goesLive(world, component)) {
    return `${name} has no previews, so Atrium cannot change its versions yet.`;
  }
  const unreadable = served(world, component).some(
    ({ project }) => !world.description.projects.has(project),
  );
  if (unreadable) {
    return `A project with a mistake in its file uses the repository of ${name} too. Correct that file in Git first.`;
  }
  return sharesWithOthers(world, component)
    ? `A project of somebody else uses the repository of ${name} too. Change the version in Git.`
    : whyClosed(world.versions, component);
}

const served = (world: World, component: Component) =>
  claimsOn(world, repositoryOf(component)).filter((claim) => runsNow(world, claim));

function together(world: World, component: Component): string[] {
  const others = served(world, component)
    .map((claim) => claim.component)
    .filter((name) => name !== component.name);
  if (others.length === 0) return [];
  const names = list(others);
  return [
    `${names} ${agree(others, "comes", "come")} from the same repository, and ${agree(others, "changes", "change")} too.`,
  ];
}

export function notReady({ checks, works, fits, asksMore }: Preview): string | undefined {
  if (checks === "running") return "Its checks are still running. Try again when they are done.";
  if (checks === "failed") return "A check failed. Correct it on its branch.";
  if (works === false) return "Its preview does not work. Correct it on its branch.";
  if (!fits) return "It does not fit with what is live now. Bring its branch up to date.";
  return asksMore
    ? "Its repository asks for more than checks, such as an approval. Look at it there."
    : undefined;
}

export const isReady = (preview: Preview) => notReady(preview) === undefined;

const readyOf = (world: World, component: Component) =>
  versionsOf(world, component).previews.filter(isReady);

const waitingOf = (world: World, component: Component) =>
  versionsOf(world, component).previews.flatMap((preview) => {
    const why = notReady(preview);
    return why ? [{ value: preview.id, text: preview.name, why }] : [];
  });

const withOlderVersions = (world: World) =>
  previewed(world).filter((component) => {
    const { live: now, older } = versionsOf(world, component);
    return now !== undefined && older.length > 0;
  });

const refusedOf = (world: World, chosen: Component[], why: (name: string) => string) =>
  world.components
    .filter((component) => !chosen.includes(component))
    .map((component) => ({
      value: component.name,
      text: component.name,
      why: whyNoVersions(world, component) ?? why(component.name),
    }));

const leftToGit = (world: World) =>
  world.components
    .filter((component) => goesLive(world, component))
    .flatMap((component) => whyNoVersions(world, component) ?? []);

function repositoryNamed(component: Component): string {
  const repository = repositoryOf(component);
  if (!repository) throw new Error(`${component.name} has no repository`);
  return repository;
}

function needsVersions(world: World): Obstacle | undefined {
  if (previewed(world).length > 0) return undefined;
  const mistake = mistakeIn(world);
  if (mistake) return mistake;
  if (world.components.length > 0) {
    return {
      title: "Atrium cannot do this here yet",
      text: "It works for components that have a preview for each branch, from a repository that is yours. Until then, change the version in Git.",
    };
  }
  return {
    title: "First, add a component",
    text: "Only a component has versions.",
    way: way("Add a component", "component"),
  };
}

function liveNow(world: World, component: Component) {
  const versions = versionsOf(world, component);
  const { runs, next } = onLive(world.runs, component.name, sharing(world, component), versions);
  const { live: held } = versions;
  return { held, runs: next?.noReport ? held : runs, didNotWork: next?.state === "failed" };
}

function undoOf(
  component: Component,
  { held, runs, didNotWork }: ReturnType<typeof liveNow>,
  to: Version,
): Undo {
  const before = runs && runs.id !== to.id ? runs : held;
  if (!before) return { never: "Nothing was live before." };
  return before === held && didNotWork
    ? { never: `${before.name} did not work, so you cannot go back to it.` }
    : way(`Go back to ${before.name}`, "back", { what: component.name, version: before.id });
}

const staysOf = (runs?: Version) =>
  runs ? `Live went on running ${runs.name}` : "Nothing ran on Live";

export const live: Path = {
  name: "Put it live",
  gives: "Makes a preview the version on Live",
  group: "Change",
  readsVersions: true,
  missing(world) {
    const none = noProject(world) ?? needsVersions(world);
    if (none) return none;
    const components = previewed(world);
    if (components.some((component) => readyOf(world, component).length > 0)) return undefined;
    const waiting = components.flatMap((component) =>
      waitingOf(world, component).map(({ text, why }) => `${text}, of ${component.name}: ${why}`),
    );
    return {
      title: "Nothing is ready",
      text:
        [...waiting, ...leftToGit(world)].join(" ") ||
        "No preview is waiting to go live. Propose a change from a branch, and it gets its own preview.",
    };
  },
  plan(world, ask) {
    const components = previewed(world).filter((one) => readyOf(world, one).length > 0);
    const component = componentNamed(
      world,
      ask.choice({
        key: "what",
        label: "Which component?",
        choices: namesOf(components),
        refused: refusedOf(
          world,
          components,
          (name) => `No preview of ${name} is ready to go live.`,
        ),
      }),
    );
    const ready = readyOf(world, component);
    const chosen = ask.choice({
      key: "version",
      label: "Which preview?",
      choices: ready.map(({ id, name, note, address }) => ({
        value: id,
        text: name,
        hint: note,
        ...(address ? { link: address } : {}),
      })),
      refused: waitingOf(world, component),
    });
    const preview = ready.find(({ id }) => id === chosen);
    if (!preview) throw new Error(`No preview is called ${chosen}`);
    const now = liveNow(world, component);
    const { held, runs } = now;
    return {
      project: component.project,
      things: served(world, component)
        .filter(({ project }) => project === component.project)
        .map((claim) => versionOf(claim.component)),
      summary: `Put ${preview.name} live on ${component.name}`,
      changes: [
        row("Goes live", preview.name),
        row("On Live now", runs?.name ?? (held ? "Nothing" : "Nothing yet")),
        row("What is new", preview.note),
      ],
      checks: [
        ...(preview.works ? [ok("Its preview works")] : []),
        ok("Every check passed"),
        ok("It fits with what is live now"),
      ],
      warnings: [
        ...(preview.works ? [] : [`${preview.name} has no preview to look at first.`]),
        ...together(world, component),
        ...(held && component.uses.length > 0
          ? ["Going back later does not undo changes to data."]
          : []),
      ],
      edit: {
        kind: "live",
        repository: repositoryNamed(component),
        version: preview.id,
        ...(held ? { live: held.id } : {}),
      },
      steps: ["The main branch is built", `${component.name} runs ${preview.name}`],
      done: {
        title: `${preview.name} is live on ${component.name}`,
        rows: runs ? [row("Before", runs.name)] : [],
      },
      stays: staysOf(runs),
      undo: undoOf(component, now, preview),
    };
  },
};

function movesTo(version: Version, runs?: Version) {
  if (!runs) return version.name;
  return runs.id === version.id
    ? `${version.name}, which still runs`
    : `From ${runs.name} to ${version.name}`;
}

export const back: Path = {
  name: "Go back a version",
  gives: "The version that ran before",
  group: "Change",
  readsVersions: true,
  missing(world) {
    const none = noProject(world) ?? needsVersions(world);
    if (none || withOlderVersions(world).length > 0) return none;
    return {
      title: "There is no older version yet",
      text: leftToGit(world).join(" ") || "Nothing of yours has had two versions on Live.",
    };
  },
  plan(world, ask) {
    const components = withOlderVersions(world);
    const component = componentNamed(
      world,
      ask.choice({
        key: "what",
        label: "Which component?",
        choices: namesOf(components),
        refused: refusedOf(
          world,
          components,
          (name) => `${name} has no older version to go back to.`,
        ),
      }),
    );
    const { older } = versionsOf(world, component);
    const now = liveNow(world, component);
    const { held, runs } = now;
    const chosen = ask.choice({
      key: "version",
      label: "To which version?",
      choices: older.map(({ id, name, note }) => ({ value: id, text: name, hint: note })),
    });
    const version = older.find(({ id }) => id === chosen);
    if (!held || !version) throw new Error(`${component.name} has no version ${chosen}`);
    return {
      project: component.project,
      things: served(world, component)
        .filter(({ project }) => project === component.project)
        .map((claim) => versionOf(claim.component)),
      summary: `Take ${component.name} back to ${version.name}`,
      changes: [row("On Live", movesTo(version, runs))],
      checks: [ok(`${version.name} still exists`)],
      warnings: [
        ...together(world, component),
        ...(component.uses.length > 0
          ? ["Its data stays as it is now. Going back does not undo changes to data."]
          : []),
      ],
      edit: {
        kind: "back",
        repository: repositoryNamed(component),
        version: version.id,
        live: held.id,
      },
      steps: ["The main branch is built", `${component.name} runs ${version.name}`],
      done: {
        title: `${component.name} is back on ${version.name}`,
        rows: runs && runs.id !== version.id ? [row("Before", runs.name)] : [],
      },
      stays: staysOf(runs),
      undo: undoOf(component, now, version),
    };
  },
};
