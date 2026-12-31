import {
  componentTypes,
  type Place,
  type Project,
  type ResourceType,
  repositoryAt,
} from "./description.ts";
import { partPath } from "./files.ts";
import { costsOf } from "./limits.ts";
import { isObstacle, ok, type Path, row, write } from "./path.ts";
import {
  askPlace,
  askProject,
  costRow,
  noProject,
  retireWay,
  runsRow,
  suffixes,
  takenComponent,
  takenName,
  versionOf,
} from "./path-common.ts";
import { canHaveEndpoint } from "./path-endpoint.ts";
import { askKeepers, backupOf, speaksRows, storageSpec, usualOf } from "./path-storage.ts";
import { whereItRuns } from "./places.ts";
import { lower, nameFault, onPlace, typeHints, typeNames } from "./words.ts";
import { claimsOn, type World } from "./world.ts";

const longestSource = 200;
const isHost = (text: string) => /^[a-z0-9.-]+(:\d+)?$/i.test(text) && text.includes(".");
const isSegment = (text: string) => /^[\w.-]+$/.test(text) && !/^\.+$/.test(text);

function isRepository(value: string): boolean {
  const [host = "", ...segments] = repositoryAt(value).split("/");
  return isHost(host) && segments.length >= 2 && segments.every(isSegment);
}

function isImage(value: string): boolean {
  const [host = "", ...segments] = value.replace(/(:[\w.-]+|@sha256:[a-f0-9]{64})$/, "").split("/");
  return (
    /(:[\w.-]+|@sha256:[a-f0-9]{64})$/.test(value) &&
    isHost(host) &&
    segments.length >= 1 &&
    segments.every(isSegment)
  );
}

function repositoryFault(world: World, project: Project, value: string): string | undefined {
  if (!value) return "Paste the address of the repository.";
  if (value.length > longestSource || !isRepository(value)) {
    return "Write a full address, for example code.example.com/lea/gift-cards.";
  }
  const others = claimsOn(world, repositoryAt(value)).filter(
    (claim) =>
      world.description.projects.get(claim.project)?.owner !== project.owner ||
      !world.mayChange(claim.project),
  );
  if (others.length === 0) return undefined;
  const whose = others.every((claim) => world.mayChange(claim.project))
    ? "A project with another owner"
    : "A project of somebody else";
  return `${whose} uses this repository. Choose another one, or add it to that project.`;
}

function imageFault(value: string): string | undefined {
  if (value.length > longestSource || !isImage(value)) {
    return "Write the name of the image with its version, for example images.example.com/lea/gift-cards:1.0.0.";
  }
  return value.endsWith(":latest") ? "Choose a version: “latest” changes by itself." : undefined;
}

export const component: Path = {
  name: "Add a component",
  gives: "Something that runs, such as a website",
  group: "Create",
  missing: noProject,
  plan(world, ask) {
    const { platform } = world.description;
    const project = askProject(world, ask);
    const type = ask.choice({
      key: "what",
      label: "What is it?",
      choices: componentTypes.map((value) => ({
        value,
        text: typeNames[value],
        hint: typeHints[value],
      })),
    });
    const name = ask.text({
      key: "name",
      label: "Name",
      hint: "For example gift-cards.",
      check: (value) => nameFault(value, "gift-cards", (one) => takenComponent(world, one)),
    });
    const from = ask.choice({
      key: "from",
      label: "Where does it come from?",
      choices: [
        { value: "repository", text: "A repository", hint: "Where its code is kept." },
        { value: "image", text: "A ready-made image", hint: "A program that is already built." },
      ],
    });
    const source = ask.text(
      from === "repository"
        ? {
            key: "source",
            label: "Address of the repository",
            hint: "For example code.example.com/lea/gift-cards.",
            check: (value) => repositoryFault(world, project, value),
          }
        : {
            key: "source",
            label: "Name of the image",
            hint: "For example images.example.com/lea/gift-cards:1.0.0.",
            check: imageFault,
          },
    );
    const stores = ask.choice({
      key: "stores",
      label: "What does it store?",
      choices: [
        { value: "nothing", text: "Nothing" },
        {
          value: "file-storage",
          text: "Files",
          hint: "Made and connected with it.",
        },
        {
          value: "database",
          text: "A database",
          hint: "Made and connected with it.",
        },
      ],
    });
    const stored: ResourceType | undefined = stores === "nothing" ? undefined : stores;
    const keepers = stored && askKeepers(world, ask, project, stored);
    if (keepers && isObstacle(keepers)) return keepers;
    const storageAt = (place: Place) => keepers && usualOf(keepers.beside(place.id), keepers.type);
    const chosen = askPlace(
      whereItRuns(platform, {
        types: [type],
        image: from === "image",
        stayHome: project.privacy === "home",
        beside: { place: project.runs, project: project.name },
        extra: (place) => storageAt(place)?.offer.cost ?? 0,
      }),
      ask,
    );
    if (isObstacle(chosen)) return chosen;

    const { place, cost } = chosen;
    const storage = storageAt(place);
    const runsFrom = from === "repository" ? repositoryAt(source) : source;
    const store = stored && `${name}-${suffixes[stored]}`;
    const { check, obstacle } = costsOf(world, project.owner, cost);
    const storeTaken = store && takenName(world, store);
    const answers = canHaveEndpoint({ type });
    const live = place.previews && from === "repository";
    return {
      project: project.name,
      things: [versionOf(name), ...(store ? [store] : [])],
      summary: `Add a ${lower(typeNames[type])} called ${name} to ${project.name}`,
      changes: [
        row(`New ${lower(typeNames[type])}`, `${name}, in ${project.name}`),
        row(from === "repository" ? "The repository" : "The image", runsFrom),
        runsRow(chosen),
        ...(store && storage
          ? [
              row(
                `With it, ${lower(typeNames[storage.type])}`,
                `${store}, ${storage.gigabytes} GB. ${backupOf(storage.type, storage.offer)}`,
              ),
              ...speaksRows(storage.offer),
            ]
          : []),
        row(
          "Goes live",
          live
            ? "At once, from the main branch"
            : "Not yet. It runs on Test, and Atrium cannot put it live there yet",
        ),
        costRow(cost),
      ],
      checks: [ok("The name is free"), ok(`It can run ${onPlace(place)}`), check],
      warnings: [],
      obstacle: storeTaken
        ? {
            title: "The name of its storage is not free",
            text: storeTaken,
          }
        : obstacle,
      edit: write({
        [partPath(project.name, "components", name)]: {
          type,
          [from]: runsFrom,
          runs: place.id,
          uses: store ? [store] : [],
        },
        ...(store && storage
          ? {
              [partPath(project.name, "resources", store)]: storageSpec(storage),
            }
          : {}),
      }),
      steps: [
        from === "repository" ? "The code is built" : "The image is fetched",
        `${name} ${answers ? "answers" : "runs"}`,
      ],
      done: {
        title: live ? `${name} is live` : `${name} runs on Test`,
        rows: [
          ...(live ? [row("Each new branch", "Gets its own preview")] : []),
          ...(answers
            ? [row("Who can reach it", "Only its own project, until you open an endpoint")]
            : []),
        ],
      },
      stays: `The rest of ${project.name} went on running`,
      undo: retireWay(world, project.name, name),
    };
  },
};
