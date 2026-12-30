import { readDocuments } from "./description.ts";
import { type Document, type Documents, isDocument, type Json } from "./documents.ts";
import { describedAt, filesOf, typePath } from "./files.ts";
import { worldOf } from "./world.ts";

export const shop = "projects/shop";

const componentTypes: Record<string, Document> = {
  "web-app": { name: "Web app", hint: "People open it in a browser.", answers: true },
  service: { name: "Service", hint: "Other components or programs call it.", answers: true },
  "background-job": {
    name: "Background job",
    hint: "It works all the time, and nobody calls it.",
    answers: false,
  },
  "scheduled-task": {
    name: "Scheduled task",
    hint: "It runs at set times, then stops.",
    answers: false,
  },
};

const sizes = [1, 5, 20];

const resourceTypes: Record<string, Document> = {
  database: {
    name: "Database",
    hint: "For data your components read and change.",
    suffix: "db",
    settings: { gigabytes: { sizes, usual: 1 } },
  },
  "file-storage": {
    name: "File storage",
    hint: "For photos, documents and other files.",
    suffix: "files",
    settings: { gigabytes: { sizes, usual: 10 } },
  },
  queue: {
    name: "Queue",
    hint: "For work that can wait.",
    suffix: "queue",
    loss: "What waits in it can be lost",
  },
  cache: {
    name: "Cache",
    hint: "For answers you want fast. It can be lost.",
    suffix: "cache",
    loss: "It can be lost",
  },
  "event-stream": {
    name: "Event stream",
    hint: "For events that several components read, in their order.",
    suffix: "events",
    loss: "Its events can be lost",
  },
  analytics: {
    name: "Analytics",
    hint: "For events you count and compare later.",
    suffix: "analytics",
    settings: { gigabytes: { sizes } },
  },
  "git-storage": {
    name: "Git storage",
    hint: "For files that keep their whole history.",
    suffix: "git",
    settings: { gigabytes: { sizes } },
  },
};

type Offers = Readonly<Record<string, Document>>;

export function typesAt(offers: Offers, keepers: Readonly<Record<string, string>> = {}) {
  const files = (folder: "components" | "resources", types: Record<string, Document>) =>
    Object.entries(types).map(([id, type], index): [string, Document] => {
      const places = Object.entries(offers).flatMap(([place, offered]): [string, Json][] => {
        const offer = offered[id];
        return offer === undefined
          ? []
          : [[place, typeof offer === "number" ? { cost: offer } : offer]];
      });
      const keeper = keepers[id];
      return [
        typePath(folder, id),
        {
          ...type,
          order: index + 1,
          ...(keeper === undefined ? {} : { keeper }),
          places: Object.fromEntries(places),
        },
      ];
    });
  return Object.fromEntries([
    ...files("components", componentTypes),
    ...files("resources", resourceTypes),
  ]);
}

const everyType = (component: number, resource: number): Document => ({
  ...Object.fromEntries(Object.keys(componentTypes).map((id) => [id, component])),
  ...Object.fromEntries(Object.keys(resourceTypes).map((id) => [id, resource])),
});

export const everyOffer = {
  home: everyType(0, 0),
  cloud: everyType(0, 0),
  paid: everyType(3, 9),
};

export const keptBy = (keepers: Readonly<Record<string, string>>) => typesAt(everyOffer, keepers);

export const offering = (changes: Partial<Record<keyof typeof everyOffer, Document>>) =>
  typesAt({
    home: { ...everyOffer.home, ...changes.home },
    cloud: { ...everyOffer.cloud, ...changes.cloud },
    paid: { ...everyOffer.paid, ...changes.paid },
  });

const everything: Record<string, Document> = {
  ...typesAt(everyOffer),
  "platform.yaml": {
    domains: ["example.com"],
    first: "cheapest",
    limits: { projects: 5, cost: 25 },
    retiredDays: 30,
    notRetired: ["atrium"],
    places: {
      home: {
        name: "At home",
        home: true,
        images: true,
      },
      cloud: {
        name: "Cloudflare",
        previews: true,
        backups: true,
      },
      paid: {
        name: "Google Cloud",
        images: true,
      },
    },
  },
  "people/sam.yaml": { runsPlatform: true },
  "people/lea.yaml": {},
  "people/kim.yaml": { limits: { projects: 1, cost: 10 } },
  "projects/shop/project.yaml": {
    owner: "lea",
    members: { sam: "change", kim: "look" },
    privacy: "public",
    runs: "cloud",
  },
  "projects/shop/components/storefront.yaml": {
    type: "web-app",
    repository: "code.example.com/lea/storefront",
    runs: "cloud",
    uses: [],
  },
  "projects/shop/components/orders.yaml": {
    type: "service",
    repository: "code.example.com/lea/orders",
    runs: "cloud",
    uses: ["shop-db"],
  },
  "projects/shop/resources/shop-db.yaml": { type: "database", gigabytes: 5, runs: "cloud" },
  "projects/shop/endpoints/shop.example.com.yaml": { to: "storefront", openTo: "internet" },
  "projects/blog/project.yaml": { owner: "sam", members: {}, privacy: "private", runs: "cloud" },
  "projects/atrium/project.yaml": { owner: "sam", members: {}, privacy: "private", runs: "cloud" },
  "projects/atrium/components/atrium.yaml": {
    type: "web-app",
    repository: "code.example.com/sam/atrium",
    runs: "cloud",
    uses: [],
  },
};

function shaped(path: string, document: Json): Json {
  const isSpec = isDocument(document) && !("apiVersion" in document) && describedAt(path);
  return isSpec ? (filesOf({ [path]: document })[path] ?? document) : document;
}

export function documents(changes: Record<string, Json | undefined> = {}): Documents {
  const all = new Map<string, Json>(Object.entries(filesOf(everything)));
  for (const [path, document] of Object.entries(changes)) {
    if (document === undefined) all.delete(path);
    else all.set(path, shaped(path, document));
  }
  return all;
}

export const groups: Readonly<Record<string, readonly string[]>> = {
  sam: [],
  lea: [],
  kim: [],
  mia: ["makers"],
  tom: ["helpers", "makers"],
};

export function worldFor(
  who: string,
  changes: Record<string, Json | undefined> = {},
  today = "2026-12-29",
) {
  const held = documents(changes);
  const { platform, ...description } = readDocuments(held);
  if (!platform) throw new Error("The example has no platform");
  return worldOf({
    who,
    groups: groups[who] ?? [],
    today,
    documents: held,
    description: { ...description, platform },
  });
}
