import type { Offer, Place, Platform, ResourceType, Type } from "./description.ts";
import { lower, typeNames } from "./words.ts";

export interface Needs {
  types: readonly Type[];
  likely?: readonly Type[];
  stayHome?: boolean;
  devices?: boolean;
  image?: boolean;
  onlyMe?: boolean;
  extra?: (place: Place) => number;
  beside?: { place: string; project: string };
}

export interface PlaceAnswer {
  place: Place;
  why: string;
  cost: number;
}

export interface Where {
  possible: PlaceAnswer[];
  impossible: { place: Place; why: string }[];
}

export const offerAt = (place: Place, type: Type): Offer =>
  place.offers.get(type) ?? { cost: 0, backups: place.backups };

const costAt = (place: Place, types: readonly Type[]) =>
  types.reduce((sum, type) => sum + offerAt(place, type).cost, 0);

const losses: Record<ResourceType, string | undefined> = {
  database: undefined,
  "file-storage": undefined,
  queue: "What waits in it can be lost",
  cache: "It can be lost",
  "event-stream": "Its events can be lost",
  analytics: undefined,
  "git-storage": undefined,
};

export const lossOf = (type: Type) => (type in losses ? losses[type as ResourceType] : undefined);

export const keepsData = (type: Type) => type in losses && lossOf(type) === undefined;

function obstacle(place: Place, needs: Needs): string | undefined {
  if (needs.stayHome && !place.home) return "It would leave your home";
  if (needs.devices && !place.home) return "It cannot reach devices at home";
  if (needs.image && !place.images) return "It does not run ready-made images yet";
  const missing = needs.types.find((type) => !place.offers.has(type));
  return missing && `It has no ${lower(typeNames[missing])} yet`;
}

export function whereItRuns(platform: Platform, needs: Needs): Where {
  const places = [...platform.places.values()];
  const beside = (place: Place) => place.id === needs.beside?.place;
  const homeFirst = platform.first === "home" || needs.onlyMe === true;
  const rank = (place: Place) => {
    if (beside(place)) return 0;
    return place.home === homeFirst ? 1 : 2;
  };
  const why = (place: Place, cost: number, first: boolean) => {
    if (needs.stayHome) return "It must stay at home";
    if (needs.devices) return "Only your home can reach your devices";
    if (needs.beside) {
      return beside(place)
        ? `${needs.beside.project} runs there too`
        : `It talks to ${needs.beside.project} over the internet`;
    }
    if (place.home && needs.onlyMe) {
      return cost === 0 ? "It costs nothing, and only you use it" : "Only you use it";
    }
    if (place.home) {
      return platform.first === "home"
        ? "The platform prefers home"
        : "It stops when your internet does";
    }
    if (first) return "The cheapest that people can reach from anywhere";
    return cost > 0 ? "It costs more" : "People can reach it from anywhere";
  };

  const possible = places
    .filter((place) => !obstacle(place, needs))
    .map((place) => ({
      place,
      cost: costAt(place, needs.likely ?? needs.types) + (needs.extra?.(place) ?? 0),
    }))
    .sort((a, b) => rank(a.place) - rank(b.place) || a.cost - b.cost)
    .map(({ place, cost }, index) => ({ place, cost, why: why(place, cost, index === 0) }));
  const impossible = places.flatMap((place) => {
    const found = obstacle(place, needs);
    return found ? [{ place, why: found }] : [];
  });
  return { possible, impossible };
}

export const costOf = (
  place: (id: string) => Place,
  parts: readonly { runs: string; type: Type }[],
) => parts.reduce((sum, { runs, type }) => sum + costAt(place(runs), [type]), 0);
