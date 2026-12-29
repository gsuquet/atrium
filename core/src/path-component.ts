import { componentTypes, partPath, type ResourceType, type Type } from "./description.ts";
import { costObstacle, ok, type Path, row, write } from "./path.ts";
import {
  askPlace,
  askProject,
  canRunThere,
  costOf,
  costRow,
  noProject,
  runsRow,
  suffixes,
  way,
} from "./path-common.ts";
import { whereItRuns } from "./places.ts";
import { lower, nameFault, typeHints, typeNames } from "./words.ts";

const repository = /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[\w.-]*[\w-][\w.-]*){2,}$/i;
const image = /^[a-z0-9.-]+(:\d+)?(\/[\w.-]+)+(:[\w.-]+|@sha256:[a-f0-9]{64})$/i;

const withoutProtocol = (address: string) =>
  address.replace(/^https:\/\//, "").replace(/(\.git)?\/?$/, "");

function repositoryFault(value: string): string | undefined {
  if (!value) return "Paste the address of the repository.";
  return repository.test(withoutProtocol(value))
    ? undefined
    : "Write a full address, for example code.example.com/lea/gift-cards.";
}

function imageFault(value: string): string | undefined {
  if (!image.test(value)) {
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
    const { platform, taken } = world.description;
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
      check: (value) => nameFault(value, "gift-cards", (one) => taken.has(one)),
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
            check: repositoryFault,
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
    if ("title" in chosen) return chosen;

    const { place } = chosen;
    const store = stored && `${name}-${suffixes[stored]}`;
    const cost = costOf(chosen, types);
    const check = world.costCheck(project.owner, cost);
    const nameTaken = store !== undefined && taken.has(store);
    const live = place.previews && from === "repository";
    return {
      project: project.name,
      summary: `Add a ${lower(typeNames[type])} called ${name} to ${project.name}`,
      changes: [
        row(`New ${lower(typeNames[type])}`, `${name}, in ${project.name}`),
        runsRow(chosen),
        ...(store && stored ? [row(`With it, a ${lower(typeNames[stored])}`, store)] : []),
        ...(live ? [row("Goes live", "At once, from the main branch")] : []),
        costRow(cost),
      ],
      checks: [ok("The name is free"), ok(canRunThere(chosen)), check],
      warnings: [],
      obstacle: nameTaken
        ? { title: `${store} exists already`, text: `Choose another name than ${name}.` }
        : costObstacle(check, project.owner, world.who),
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
                ...(stored === "file-storage" ? { gigabytes: 10 } : { gigabytes: 1 }),
                runs: place.id,
              },
            }
          : {}),
      }),
      steps: [
        from === "repository" ? "The code is built" : "The image is fetched",
        `${name} answers`,
      ],
      done: {
        title: live ? `${name} is live` : `${name} runs on Test`,
        rows: [
          ...(live ? [row("Each new branch", "Gets its own preview")] : []),
          row("Who can open it", `Only the people of ${project.name}`),
        ],
      },
      stays: `The rest of ${project.name} goes on running`,
      undo: way("Retire it", "retire", { what: name }),
    };
  },
};
