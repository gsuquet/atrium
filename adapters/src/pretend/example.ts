import { type Document, filesOf, type Versions } from "@atrium/core";
import type { People } from "./sign-in.ts";

const everythingFor = (component: number, resource: number, database: Document) => ({
  "web-app": component,
  service: component,
  "background-job": component,
  "scheduled-task": component,
  database: { cost: resource, ...database },
  "file-storage": resource,
  queue: resource,
  cache: resource,
  "event-stream": resource,
  analytics: resource,
  "git-storage": resource,
});

export const documents: Readonly<Record<string, Document>> = filesOf({
  "platform.yaml": {
    domains: ["example.com"],
    first: "cheapest",
    limits: { projects: 5, cost: 25 },
    retiredDays: 30,
    notRetired: ["atrium"],
    resources: { "file-storage": "cloudflare" },
    places: {
      cloudflare: {
        name: "Cloudflare",
        previews: true,
        backups: true,
        offers: everythingFor(0, 0, { largest: 0.5, speaks: "SQLite" }),
      },
      home: {
        name: "At home",
        home: true,
        images: true,
        offers: everythingFor(0, 0, { speaks: "PostgreSQL" }),
      },
      "google-cloud": {
        name: "Google Cloud",
        images: true,
        backups: true,
        offers: everythingFor(3, 9, { speaks: "PostgreSQL" }),
      },
    },
  },
  "people/sam.yaml": { runsPlatform: true },
  "groups/makers.yaml": { limits: { projects: 10, cost: 100 } },
  "people/ana.yaml": { limits: { projects: 2, cost: 10 } },
  "projects/shop/project.yaml": {
    owner: "lea",
    members: { sam: "change" },
    privacy: "public",
    runs: "cloudflare",
  },
  "projects/shop/components/storefront.yaml": {
    type: "web-app",
    repository: "code.example.com/lea/storefront",
    runs: "cloudflare",
    uses: ["shop-db"],
  },
  "projects/shop/components/orders.yaml": {
    type: "service",
    repository: "code.example.com/lea/orders",
    runs: "cloudflare",
    uses: ["shop-db"],
  },
  "projects/shop/components/mailer.yaml": {
    type: "background-job",
    image: "images.example.com/lea/mailer:1.3.0",
    runs: "google-cloud",
    uses: ["shop-queue"],
  },
  "projects/shop/resources/shop-db.yaml": {
    type: "database",
    gigabytes: 0.5,
    runs: "cloudflare",
  },
  "projects/shop/resources/shop-queue.yaml": { type: "queue", runs: "google-cloud" },
  "projects/shop/endpoints/shop.example.com.yaml": { to: "storefront", openTo: "internet" },
  "projects/blog/project.yaml": {
    owner: "sam",
    members: { lea: "look" },
    privacy: "public",
    runs: "cloudflare",
  },
  "projects/blog/components/site.yaml": {
    type: "web-app",
    repository: "code.example.com/sam/site",
    runs: "cloudflare",
    uses: [],
  },
  "projects/blog/endpoints/blog.example.com.yaml": { to: "site", openTo: "internet" },
  "projects/workshop/project.yaml": {
    owner: "group:makers",
    members: {},
    privacy: "private",
    runs: "cloudflare",
  },
  "projects/smart-home/project.yaml": {
    owner: "sam",
    members: {},
    privacy: "home",
    runs: "home",
  },
  "projects/smart-home/components/home-assistant.yaml": {
    type: "service",
    image: "images.example.com/sam/home-assistant:2026.12",
    runs: "home",
    uses: ["home-files"],
  },
  "projects/smart-home/resources/home-files.yaml": {
    type: "file-storage",
    gigabytes: 10,
    runs: "home",
  },
});

export const people: People = {
  sam: ["makers"],
  lea: [],
  ana: [],
  mia: ["makers"],
};

export const file = "atrium.yaml";

export const versions: Readonly<Record<string, Versions>> = {
  "code.example.com/lea/storefront": {
    belongsTo: { projects: ["shop"], file },
    live: { name: "delivery-dates", note: "Shows when an order arrives", id: "c3" },
    previews: [
      {
        name: "gift-cards",
        note: "Gift cards, and 3 fixes",
        id: "c4",
        address: "gift-cards.preview.example.com",
        works: true,
        checks: "passed",
        fits: true,
      },
      {
        name: "dark-menu",
        note: "A menu for dark mode",
        id: "c5",
        address: "dark-menu.preview.example.com",
        works: true,
        checks: "failed",
        fits: true,
      },
    ],
    older: [
      { name: "new-footer", note: "A new footer", id: "c2" },
      { name: "faster-images", note: "Smaller images", id: "c1" },
    ],
  },
  "code.example.com/lea/orders": {
    belongsTo: { projects: ["shop"], file },
    live: { name: "first-orders", note: "Takes orders", id: "o1" },
    previews: [
      {
        name: "stock",
        note: "Shows what is in stock",
        id: "o2",
        works: true,
        checks: "running",
        fits: true,
      },
    ],
    older: [],
  },
  "code.example.com/sam/site": {
    belongsTo: { projects: ["blog"], file },
    live: { name: "first-notes", note: "Notes and articles", id: "s2" },
    previews: [],
    older: [{ name: "hello", note: "One page", id: "s1" }],
  },
};
