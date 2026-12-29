import type { Ask, Choice } from "./ask.ts";
import type { Component, Offer, Place, Project, ResourceType } from "./description.ts";
import type { Document } from "./documents.ts";
import { type Obstacle, row } from "./path.ts";
import { askPlatform } from "./path-common.ts";
import { keepsData, offerAt, whereItRuns } from "./places.ts";
import type { Row } from "./ports.ts";
import { euros, lower, monthly, typeNames } from "./words.ts";
import type { World } from "./world.ts";

export interface Storage {
  type: ResourceType;
  place: Place;
  offer: Offer;
  gigabytes?: number;
}

export interface Keepers {
  type: ResourceType;
  beside(place: string): Storage[];
}

const usualSizes = [1, 5, 20];

function keepersOf(world: World, project: Project, type: ResourceType, beside: string): Storage[] {
  const { platform } = world.description;
  const { possible } = whereItRuns(platform, {
    types: [type],
    stayHome: project.privacy === "home",
    beside: { place: beside, project: project.name },
  });
  const keepers = possible.map(({ place }) => ({ type, place, offer: offerAt(place, type) }));
  const named = keepers.filter(({ place }) => place.id === platform.resources.get(type));
  return named.length > 0 ? named : keepers;
}

export function askKeepers(
  world: World,
  ask: Ask,
  project: Project,
  type: ResourceType,
): Keepers | Obstacle {
  const all = keepersOf(world, project, type, project.runs);
  const name = lower(typeNames[type]);
  if (all.length === 0) {
    const where = project.privacy === "home" ? " at home" : "";
    return {
      title: "Nothing can hold this yet",
      text: `The platform has no ${name}${where} yet. Change an answer, or ${askPlatform}.`,
    };
  }
  const languages = [...new Set(all.flatMap(({ offer }) => offer.speaks ?? []))].sort();
  const cheapest = (language: string) =>
    Math.min(
      ...all.filter(({ offer }) => offer.speaks === language).map(({ offer }) => offer.cost),
    );
  const spoken =
    languages.length > 1
      ? ask.mustChoose({
          key: "speaks",
          label: `Which ${name} does your code need?`,
          missing: "Choose what your code speaks.",
          choices: languages.map((value) => ({
            value,
            text: value,
            hint: `From ${euros(cheapest(value))} a month.`,
          })),
        })
      : languages[0];
  return {
    type,
    beside: (place) =>
      keepersOf(world, project, type, place).filter(({ offer }) => offer.speaks === spoken),
  };
}

export function firstOf([first]: readonly Storage[]): Storage {
  if (!first) throw new Error("Nothing can hold it");
  return first;
}

export function usualSize(storage: Storage): Storage {
  const usual = storage.type === "file-storage" ? 10 : 1;
  return { ...storage, gigabytes: Math.min(usual, storage.offer.largest ?? usual) };
}

const mostOf = ({ offer }: Storage) => offer.largest ?? Number.POSITIVE_INFINITY;

function sizesOf(keepers: readonly Storage[]): number[] {
  const sizes = keepers.flatMap((keeper) => {
    const usual = usualSizes.filter((size) => size <= mostOf(keeper));
    return usual.length > 0 ? usual : [mostOf(keeper)];
  });
  return [...new Set(sizes)].sort((one, other) => one - other);
}

export function askSize(ask: Ask, keepers: readonly Storage[]): Storage {
  const first = firstOf(keepers);
  if (!keepsData(first.type)) return first;
  const keeperOf = (size: number) => keepers.find((keeper) => size <= mostOf(keeper)) ?? first;
  const most = Math.max(...keepers.map(mostOf));
  const sizes = sizesOf(keepers);
  const differ = new Set(sizes.map((size) => keeperOf(size).offer.cost)).size > 1;
  const chosen = ask.choice({
    key: "size",
    label: "Size",
    hint: "The size is not in the cost yet.",
    choices: sizes.map(
      (size): Choice => ({
        value: `${size}`,
        text: `${size} GB`,
        ...(differ ? { hint: `${monthly(keeperOf(size).offer.cost)}.` } : {}),
      }),
    ),
    refused: usualSizes
      .filter((size) => size > most)
      .map((size) => ({
        value: `${size}`,
        text: `${size} GB`,
        why: `One holds ${most} GB at most. Choose a smaller size.`,
      })),
  });
  return { ...keeperOf(Number(chosen)), gigabytes: Number(chosen) };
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
