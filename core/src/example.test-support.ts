import { readDocuments } from "./description.ts";
import { type Document, type Documents, isDocument, type Json } from "./documents.ts";
import { describedAt, filesOf } from "./files.ts";
import { worldOf } from "./world.ts";

export const shop = "projects/shop";

const everything: Record<string, Document> = {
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
        offers: {
          "web-app": 0,
          service: 0,
          "background-job": 0,
          "scheduled-task": 0,
          database: 0,
          "file-storage": 0,
          queue: 0,
          cache: 0,
          "event-stream": 0,
          analytics: 0,
          "git-storage": 0,
        },
      },
      cloud: {
        name: "Cloudflare",
        previews: true,
        backups: true,
        offers: {
          "web-app": 0,
          service: 0,
          "background-job": 0,
          "scheduled-task": 0,
          database: 0,
          "file-storage": 0,
          queue: 0,
          cache: 0,
          "event-stream": 0,
          analytics: 0,
          "git-storage": 0,
        },
      },
      paid: {
        name: "Google Cloud",
        images: true,
        offers: {
          "web-app": 3,
          service: 3,
          "background-job": 3,
          "scheduled-task": 3,
          database: 9,
          "file-storage": 9,
          queue: 9,
          cache: 9,
          "event-stream": 9,
          analytics: 9,
          "git-storage": 9,
        },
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
