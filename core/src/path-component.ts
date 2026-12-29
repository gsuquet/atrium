import {
  type Component,
  componentTypes,
  partPath,
  type ResourceType,
  type Type,
} from "./description.ts";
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
  takenName,
} from "./path-common.ts";
import { whereItRuns } from "./places.ts";
import { lower, nameFault, onPlace, typeHints, typeNames } from "./words.ts";
import { repositoryOf, type World } from "./world.ts";

const longestSource = 200;
const isHost = (text: string) => /^[a-z0-9.-]+(:\d+)?$/i.test(text) && text.includes(".");
const isSegment = (text: string) => /^[\w.-]+$/.test(text) && !/^\.+$/.test(text);

const withoutProtocol = (address: string) =>
  address
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "")
    .replace(/\.git$/, "");

function isRepository(value: string): boolean {
  const [host = "", ...segments] = withoutProtocol(value).split("/");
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

function repositoryFault(world: World, value: string): string | undefined {
  if (!value) return "Paste the address of the repository.";
  if (value.length > longestSource || !isRepository(value)) {
    return "Write a full address, for example code.example.com/lea/gift-cards.";
  }
  const same = (component: Component) =>
    repositoryOf(component)?.toLowerCase() === withoutProtocol(value).toLowerCase();
  const others = [...world.description.components.values()].filter(same);
  return others.every(({ project }) => world.mayChange(project))
    ? undefined
    : "A project of somebody else uses this repository. Choose another one, or ask to join that project.";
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
      label: "What is it",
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
      check: (value) => nameFault(value, "gift-cards", (one) => takenName(world, one)),
    });
    const from = ask.choice({
      key: "from",
      label: "Where does it come from",
      choices: [
        { value: "repository", text: "A repository" },
        { value: "image", text: "A ready-made image" },
      ],
    });
    const source = ask.text(
      from === "repository"
        ? {
            key: "source",
            label: "Address of the repository",
            hint: "For example code.example.com/lea/gift-cards.",
            check: (value) => repositoryFault(world, value),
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
      label: "What does it store",
      choices: [
        { value: "nothing", text: "Nothing" },
        {
          value: "file-storage",
          text: "Files",
          hint: "Made and connected with it, and backed up every night.",
        },
        {
          value: "database",
          text: "A database",
          hint: "Made and connected with it, and backed up every night.",
        },
      ],
    });
    const stored: ResourceType | undefined = stores === "nothing" ? undefined : stores;
    const types: Type[] = stored ? [type, stored] : [type];
    const chosen = askPlace(
      whereItRuns(platform, {
        types,
        image: from === "image",
        stayHome: project.privacy === "home",
        beside: { place: project.runs, project: project.name },
      }),
      ask,
    );
    if (isObstacle(chosen)) return chosen;

    const { place, cost } = chosen;
    const store = stored && `${name}-${suffixes[stored]}`;
    const { check, obstacle } = costsOf(world, project.owner, cost);
    const storeTaken = store && takenName(world, store);
    const answers = type === "web-app" || type === "service";
    const gigabytes = stored === "file-storage" ? 10 : 1;
    const live = place.previews && from === "repository";
    return {
      project: project.name,
      summary: `Add a ${lower(typeNames[type])} called ${name} to ${project.name}`,
      changes: [
        row(`New ${lower(typeNames[type])}`, `${name}, in ${project.name}`),
        runsRow(chosen),
        ...(store && stored
          ? [
              row(
                `With it, ${lower(typeNames[stored])}`,
                `${store}, ${gigabytes} GB, backed up every night`,
              ),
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
            text: `Choose another name than ${name}: ${storeTaken}`,
          }
        : obstacle,
      edit: write({
        [partPath(project.name, "components", name)]: {
          type,
          [from]: from === "repository" ? withoutProtocol(source) : source,
          runs: place.id,
          uses: store ? [store] : [],
        },
        ...(store && stored
          ? {
              [partPath(project.name, "resources", store)]: {
                type: stored,
                gigabytes,
                runs: place.id,
              },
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
      stays: `The rest of ${project.name} goes on running`,
      undo: retireWay(
        world,
        project.name,
        name,
        store ? `. ${store} goes on, and you can retire it too` : "",
      ),
    };
  },
};
