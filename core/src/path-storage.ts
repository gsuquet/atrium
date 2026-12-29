import type { Ask, Choice } from "./ask.ts";
import type { Component, Offer, Place, Project, ResourceType } from "./description.ts";
import type { Document } from "./documents.ts";
import { type Obstacle, row } from "./path.ts";
import { askPlatform } from "./path-common.ts";
import { keepsData, offerAt, whereItRuns } from "./places.ts";
import type { Row } from "./ports.ts";
import { lower, monthly, typeNames } from "./words.ts";
import type { World } from "./world.ts";

export interface Storage {
  type: ResourceType;
  place: Place;
  offer: Offer;
  gigabytes?: number;
}

interface Keeper {
  place: Place;
  offer: Offer;
}

const usualSizes = [1, 5, 20];

function keepersOf(world: World, type: ResourceType, project: Project, beside: string): Keeper[] {
  const { platform } = world.description;
  const { possible } = whereItRuns(platform, {
    types: [type],
    stayHome: project.privacy === "home",
    beside: { place: beside, project: project.name },
  });
  const keepers = possible.map(({ place }) => ({ place, offer: offerAt(place, type) }));
  const chosen = keepers.filter(({ place }) => place.id === platform.resources.get(type));
  return chosen.length > 0 ? chosen : keepers;
}

const holds = ({ offer: { largest = Number.POSITIVE_INFINITY } }: Keeper, gigabytes: number) =>
  gigabytes <= largest;

function sizesOf(keepers: readonly Keeper[]): number[] {
  const sizes = keepers.flatMap((keeper) => {
    const usual = usualSizes.filter((size) => holds(keeper, size));
    return usual.length > 0 ? usual : [keeper.offer.largest ?? 0];
  });
  return [...new Set(sizes)].sort((one, other) => one - other);
}

function withPrices(options: { value: string; text: string; cost: number }[]): Choice[] {
  const differ = new Set(options.map(({ cost }) => cost)).size > 1;
  return options.map(({ value, text, cost }) => ({
    value,
    text,
    ...(differ ? { hint: `${monthly(cost)}.` } : {}),
  }));
}

const costOf = (keeper: Keeper | undefined) => keeper?.offer.cost ?? 0;

function askLanguage(ask: Ask, type: ResourceType, keepers: Keeper[]): Keeper[] {
  const languages = [...new Set(keepers.flatMap(({ offer }) => offer.speaks ?? []))];
  if (languages.length < 2) return keepers;
  const speaking = (language: string) => keepers.filter(({ offer }) => offer.speaks === language);
  return speaking(
    ask.choice({
      key: "speaks",
      label: `Which ${lower(typeNames[type])} does your code need?`,
      choices: withPrices(
        languages.map((value) => ({ value, text: value, cost: costOf(speaking(value)[0]) })),
      ),
    }),
  );
}

function askSize(ask: Ask, keepers: Keeper[]): number {
  const keeperOf = (size: number) => keepers.find((keeper) => holds(keeper, size));
  return Number(
    ask.choice({
      key: "size",
      label: "Size",
      hint: "The cost shown here does not count it yet.",
      choices: withPrices(
        sizesOf(keepers).map((size) => ({
          value: `${size}`,
          text: `${size} GB`,
          cost: costOf(keeperOf(size)),
        })),
      ),
    }),
  );
}

export function askStorage(
  world: World,
  ask: Ask,
  type: ResourceType,
  { project, beside, usual }: { project: Project; beside: string; usual?: number },
): Storage | Obstacle {
  const all = keepersOf(world, type, project, beside);
  if (all.length === 0) {
    const where = project.privacy === "home" ? " at home" : "";
    return {
      title: "Nothing can hold this yet",
      text: `The platform has no ${lower(typeNames[type])}${where} yet. Change an answer, or ${askPlatform}.`,
    };
  }
  const keepers = askLanguage(ask, type, all);
  const [first] = keepers as [Keeper];
  if (!keepsData(type)) return { type, ...first };
  if (usual !== undefined) {
    return { type, ...first, gigabytes: Math.min(usual, first.offer.largest ?? usual) };
  }
  const gigabytes = askSize(ask, keepers);
  const keeper = keepers.find((one) => holds(one, gigabytes)) ?? first;
  return { type, ...keeper, gigabytes };
}

export function besideOf(project: Project, users: readonly Component[]): string {
  const [first, ...others] = new Set(users.map(({ runs }) => runs));
  return first !== undefined && others.length === 0 ? first : project.runs;
}

export const speaksRows = ({ offer: { speaks } }: Storage): Row[] =>
  speaks === undefined ? [] : [row("Your code needs", speaks)];

export const backupOf = ({ backups }: Offer) =>
  backups ? "Backed up every night" : "No backup yet";

export const storageSpec = ({ type, gigabytes, place }: Storage): Document => ({
  type,
  ...(gigabytes === undefined ? {} : { gigabytes }),
  runs: place.id,
});
