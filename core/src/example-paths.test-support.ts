import type { Document, Json } from "./documents.ts";
import { documents, worldFor } from "./example.test-support.ts";
import { specIn } from "./files.ts";
import type { Answers, Preview, Versions } from "./ports.ts";
import { type PathId, prepareIn } from "./prepare.ts";

export type Changes = Record<string, Json | undefined>;

const preview = (id: string, name: string, more: Partial<Preview> = {}): Preview => ({
  id,
  name,
  note: `What ${name} brings`,
  works: true,
  checks: "passed",
  fits: true,
  ...more,
});

export const storefront = "code.example.com/lea/storefront";

export const versions: ReadonlyMap<string, Versions> = new Map([
  [
    storefront,
    {
      belongsTo: { projects: ["shop", "blog"], file: "names.yaml" },
      live: { id: "r3", name: "delivery-dates", note: "Dates" },
      previews: [
        preview("p1", "gift-cards", { address: "https://gift-cards.example.com" }),
        preview("p2", "dark-menu", { checks: "failed" }),
        preview("p3", "slow", { checks: "running" }),
        preview("p4", "white", { works: false }),
        preview("p5", "old", { fits: false }),
      ],
      older: [
        { id: "r2", name: "new-footer", note: "Footer" },
        { id: "r1", name: "faster-images", note: "Images" },
      ],
    },
  ],
  [
    "code.example.com/lea/orders",
    { belongsTo: { projects: ["shop"], file: "names.yaml" }, previews: [], older: [] },
  ],
]);

const specsOf = (files: Readonly<Record<string, Json>>) =>
  Object.fromEntries(Object.entries(files).map(([path, file]) => [path, specIn(file)]));

export function prepareAs(
  who: string,
  path: PathId,
  answers: Answers = {},
  changes: Changes = {},
  { today = "2026-12-29", held = versions } = {},
) {
  const world = { ...worldFor(who, changes, today), versions: held };
  const { preparation, press } = prepareIn(world, path, answers);
  const question = (key: string) => preparation.questions.find((one) => one.key === key);
  const shown = "shown" in preparation ? preparation.shown : undefined;
  return {
    state: preparation.state,
    questions: preparation.questions,
    obstacle: preparation.state === "blocked" ? preparation.obstacle : undefined,
    seen: preparation.state === "ready" ? preparation.seen : undefined,
    shown,
    warnings: shown?.warnings,
    undo: shown?.undo,
    checks: shown?.checks,
    press,
    question,
    fault: (key: string) => question(key)?.fault,
    choices: (key: string) => question(key)?.choices?.map(({ value }) => value),
    row: (name: string) => shown?.changes.find((one) => one.name === name)?.value,
    done: (name: string) => press?.pressed.done.rows.find((one) => one.name === name)?.value,
    written: press?.edit.kind === "write" ? specsOf(press.edit.documents) : undefined,
  };
}

export const documentOf = (path: string) => specIn(documents().get(path));
export const paidShop: Document = {
  owner: "lea",
  members: { sam: "change" },
  privacy: "public",
  runs: "paid",
};
export const homeShop: Document = { owner: "lea", members: {}, privacy: "home", runs: "home" };
export const retired = { since: "2026-12-01", until: "2026-12-31", by: "lea" };
export const limited = (projects: number, cost: number) => ({ limits: { projects, cost } });
