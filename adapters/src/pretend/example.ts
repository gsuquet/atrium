import type { Document, Versions } from "@atrium/core";

const offers = {
  "web-app": 0,
  service: 0,
  "background-job": 0,
  "scheduled-task": 0,
  database: 0,
  "file-storage": 0,
  queue: 0,
  cache: 0,
};

export const documents: Readonly<Record<string, Document>> = {
  "platform.yaml": {
    domains: ["example.com"],
    first: "cheapest",
    limits: { projects: 5, cost: 25 },
    "retired-days": 30,
    "not-retired": ["atrium"],
    places: { cloudflare: { name: "Cloudflare", previews: true, backups: true, offers } },
  },
  "people/sam.yaml": { "runs-platform": true },
  "people/lea.yaml": {},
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
  "projects/shop/resources/shop-db.yaml": {
    type: "database",
    gigabytes: 1,
    runs: "cloudflare",
  },
  "projects/shop/endpoints/shop.example.com.yaml": { to: "storefront", "open-to": "internet" },
};

export const versions: Readonly<Record<string, Versions>> = {
  "code.example.com/lea/storefront": {
    live: { name: "delivery-dates", note: "Shows when an order arrives", id: "c3" },
    previews: [
      {
        name: "gift-cards",
        note: "Gift cards, and 3 fixes",
        id: "c4",
        works: true,
        checks: "passed",
        fits: true,
      },
      {
        name: "dark-menu",
        note: "A menu for dark mode",
        id: "c5",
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
    live: { name: "first-orders", note: "Takes orders", id: "o1" },
    previews: [],
    older: [],
  },
};
