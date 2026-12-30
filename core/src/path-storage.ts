import type { Ask, Choice } from "./ask.ts";
import type { Component, Place, Project } from "./description.ts";
import type { Document } from "./documents.ts";
import { type Obstacle, row } from "./path.ts";
import { askPlatform } from "./path-common.ts";
import { lossOf, offerAt, whereItRuns } from "./places.ts";
import type { Row } from "./ports.ts";
import type { Offer, ResourceType } from "./types.ts";
import { lower, monthly } from "./words.ts";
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

function keepersOf(world: World, project: Project, type: ResourceType, beside: string): Storage[] {
  const { platform } = world.description;
  const { possible } = whereItRuns(platform, {
    types: [type],
    stayHome: project.privacy === "home",
    beside: { place: beside, project: project.name },
  });
  const keepers = possible.map(({ place }) => ({ type, place, offer: offerAt(place, type) }));
  const named = keepers.filter(({ place }) => place.id === type.keeper);
  return named.length > 0 ? named : keepers;
}

export function askKeepers(
  world: World,
  ask: Ask,
  project: Project,
  type: ResourceType,
): Keepers | Obstacle {
  const all = keepersOf(world, project, type, project.runs);
  const name = lower(type.name);
  if (all.length === 0) {
    const where = project.privacy === "home" ? " at home" : "";
    return {
      title: "Nothing can hold this yet",
      text: `The platform has no ${name}${where} yet. Change an answer, or ${askPlatform}.`,
    };
  }
  const languages = [...new Set(all.flatMap(({ offer }) => offer.speaks ?? []))].sort();
  const spoken =
    languages.length > 1
      ? ask.mustChoose({
          key: "speaks",
          label: `Which ${name} does your code need?`,
          missing: "Choose what your code speaks.",
          choices: languages.map((value) => ({ value, text: value })),
        })
      : languages[0];
  return {
    type,
    beside: (place) =>
      keepersOf(world, project, type, place).filter(({ offer }) => offer.speaks === spoken),
  };
}

const mostOf = ({ offer }: Storage) => offer.largest ?? Number.POSITIVE_INFINITY;

function keeperOf(keepers: readonly Storage[], size: number): Storage {
  const keeper = keepers.find((one) => size <= mostOf(one)) ?? keepers[0];
  if (!keeper) throw new Error("Nothing can hold it");
  return keeper;
}

export function usualOf(keepers: readonly Storage[], { gigabytes }: ResourceType): Storage {
  const usual = gigabytes?.usual;
  const keeper = keeperOf(keepers, usual ?? 0);
  return usual === undefined ? keeper : { ...keeper, gigabytes: Math.min(usual, mostOf(keeper)) };
}

function sizesOf(keepers: readonly Storage[], usual: readonly number[]): number[] {
  const sizes = keepers.flatMap((keeper) => {
    const fitting = usual.filter((size) => size <= mostOf(keeper));
    const held = fitting.length > 0 ? fitting : [mostOf(keeper)];
    return held.filter((size) => keeperOf(keepers, size) === keeper);
  });
  return [...new Set(sizes)].sort((one, other) => one - other);
}

export function askSize(
  ask: Ask,
  { type: { gigabytes } }: Keepers,
  keepers: readonly Storage[],
): Storage {
  if (!gigabytes) return keeperOf(keepers, 0);
  const most = Math.max(...keepers.map(mostOf));
  const sizes = sizesOf(keepers, gigabytes.sizes);
  const chosen = ask.choice({
    key: "size",
    label: "Size",
    hint: "The size is not in the cost yet.",
    choices: sizes.map(
      (size): Choice => ({
        value: `${size}`,
        text: `${size} GB`,
        hint: `${monthly(keeperOf(keepers, size).offer.cost)}.`,
      }),
    ),
    refused: gigabytes.sizes
      .filter((size) => size > most)
      .map((size) => ({
        value: `${size}`,
        text: `${size} GB`,
        why: `One holds ${most} GB at most. Choose a smaller size.`,
      })),
  });
  return { ...keeperOf(keepers, Number(chosen)), gigabytes: Number(chosen) };
}

export function besideOf(project: Project, users: readonly Component[]): string {
  const [first, ...others] = new Set(users.map(({ runs }) => runs));
  return first !== undefined && others.length === 0 ? first : project.runs;
}

export const speaksRows = ({ speaks }: Offer): Row[] =>
  speaks === undefined ? [] : [row("Your code must speak", speaks)];

export function backupOf(type: ResourceType, { backups }: Offer): string {
  const loss = lossOf(type);
  if (loss !== undefined) return `None. ${loss}`;
  return backups ? "Backed up every night" : "No backup yet";
}

export const storageSpec = ({ type, gigabytes, place }: Storage): Document => ({
  type: type.id,
  ...(gigabytes === undefined ? {} : { gigabytes }),
  runs: place.id,
});
