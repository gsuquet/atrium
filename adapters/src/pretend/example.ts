import { type Document, filesOf, type Versions } from "@atrium/core";
import type { People } from "./sign-in.ts";

const placesFor = (component: number) => ({
  cloudflare: { cost: 0 },
  home: { cost: 0 },
  "google-cloud": { cost: component },
});

const componentType = (order: number, name: string, hint: string, answers: boolean): Document => ({
  name,
  hint,
  order,
  answers,
  places: placesFor(3),
});

const resourceType = (
  order: number,
  name: string,
  hint: string,
  suffix: string,
  more: Document,
): Document => ({ name, hint, order, suffix, places: placesFor(9), ...more });

const sizes = [1, 5, 20];

const types = {
  "types/components/web-app.yaml": componentType(
    1,
    "Web app",
    "People open it in a browser.",
    true,
  ),
  "types/components/service.yaml": componentType(
    2,
    "Service",
    "Other components or programs call it.",
    true,
  ),
  "types/components/background-job.yaml": componentType(
    3,
    "Background job",
    "It works all the time, and nobody calls it.",
    false,
  ),
  "types/components/scheduled-task.yaml": componentType(
    4,
    "Scheduled task",
    "It runs at set times, then stops.",
    false,
  ),
  "types/resources/database.yaml": resourceType(
    1,
    "Database",
    "For data your components read and change.",
    "db",
    {
      settings: { gigabytes: { sizes, usual: 1 } },
      places: {
        cloudflare: { cost: 0, largest: 0.5, speaks: "SQLite" },
        home: { cost: 0, speaks: "PostgreSQL" },
        "google-cloud": { cost: 9, speaks: "PostgreSQL" },
      },
    },
  ),
  "types/resources/file-storage.yaml": resourceType(
    2,
    "File storage",
    "For photos, documents and other files.",
    "files",
    { settings: { gigabytes: { sizes, usual: 10 } }, keeper: "cloudflare" },
  ),
  "types/resources/queue.yaml": resourceType(3, "Queue", "For work that can wait.", "queue", {
    loss: "What waits in it can be lost",
  }),
  "types/resources/cache.yaml": resourceType(
    4,
    "Cache",
    "For answers you want fast. It can be lost.",
    "cache",
    { loss: "It can be lost" },
  ),
  "types/resources/event-stream.yaml": resourceType(
    5,
    "Event stream",
    "For events that several components read, in their order.",
    "events",
    { loss: "Its events can be lost" },
  ),
  "types/resources/analytics.yaml": resourceType(
    6,
    "Analytics",
    "For events you count and compare later.",
    "analytics",
    { settings: { gigabytes: { sizes } } },
  ),
  "types/resources/git-storage.yaml": resourceType(
    7,
    "Git storage",
    "For files that keep their whole history.",
    "git",
    { settings: { gigabytes: { sizes } } },
  ),
};

export const documents: Readonly<Record<string, Document>> = filesOf({
  ...types,
  "platform.yaml": {
    domains: ["example.com"],
    first: "cheapest",
    limits: { projects: 5, cost: 25 },
    retiredDays: 30,
    notRetired: ["atrium"],
    places: {
      cloudflare: {
        name: "Cloudflare",
        previews: true,
        backups: true,
      },
      home: {
        name: "At home",
        home: true,
        images: true,
      },
      "google-cloud": {
        name: "Google Cloud",
        images: true,
        backups: true,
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
