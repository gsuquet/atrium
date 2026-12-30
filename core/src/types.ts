import { type Fields, Unreadable } from "./documents.ts";

export interface Offer {
  cost: number;
  largest?: number;
  speaks?: string;
  backups: boolean;
}

interface Offered {
  id: string;
  name: string;
  hint: string;
  order: number;
  offers: ReadonlyMap<string, Offer>;
}

export interface ComponentType extends Offered {
  answers: boolean;
}

export interface ResourceType extends Offered {
  suffix: string;
  loss?: string;
  gigabytes?: { sizes: number[]; usual?: number };
  keeper?: string;
}

export type Type = ComponentType | ResourceType;

type Places = ReadonlyMap<string, { backups: boolean }> | undefined;

function offerIn(offer: Fields, backups: boolean): Offer {
  return {
    cost: offer.number("cost"),
    ...(offer.has("largest") ? { largest: offer.positive("largest") } : {}),
    ...(offer.has("speaks") ? { speaks: offer.text("speaks") } : {}),
    backups: offer.has("backups") ? offer.flag("backups") : backups,
  };
}

function checkLanguages(all: Fields, offers: Offered["offers"]) {
  const speaking = [...offers].flatMap(([place, { speaks }]) =>
    speaks === undefined ? [] : [{ place, speaks }],
  );
  const [first] = speaking;
  if (!first) return;
  for (const [place, { speaks }] of offers) {
    const field = `${all.pathOf(place)}.speaks`;
    if (speaks === undefined)
      throw new Unreadable(`${field} is missing, and ${first.place} has it`);
    const other = speaking.find((one) => one.speaks.toLowerCase() === speaks.toLowerCase());
    if (other && other.speaks !== speaks) {
      throw new Unreadable(
        `${field} is “${speaks}”, and ${other.place} writes it “${other.speaks}”`,
      );
    }
  }
}

function offeredIn(id: string, fields: Fields, places: Places): Offered {
  const all = fields.section("places");
  const written = all.keys();
  const unknown = places && written.find((place) => !places.has(place));
  if (unknown !== undefined) {
    throw new Unreadable(`${all.pathOf(unknown)} is not a place of the platform`);
  }
  const offers = new Map(
    [...(places?.keys() ?? written)]
      .filter((place) => written.includes(place))
      .map((place) => [place, offerIn(all.section(place), places?.get(place)?.backups ?? false)]),
  );
  checkLanguages(all, offers);
  return {
    id,
    name: fields.text("name"),
    hint: fields.text("hint"),
    order: fields.whole("order", 1000),
    offers,
  };
}

export function componentTypeIn(id: string, fields: Fields, places: Places): ComponentType {
  if (!fields.has("answers")) throw new Unreadable(`${fields.pathOf("answers")} is missing`);
  return { ...offeredIn(id, fields, places), answers: fields.flag("answers") };
}

function suffixIn(fields: Fields): string {
  const suffix = fields.text("suffix");
  if (!/^[a-z0-9]([a-z0-9-]{0,8}[a-z0-9])?$/.test(suffix)) {
    throw new Unreadable(
      `${fields.pathOf("suffix")} must be small letters, numbers and dashes, 10 at most`,
    );
  }
  if (suffix.endsWith("previews")) {
    throw new Unreadable(`${fields.pathOf("suffix")} cannot be the end of the name of a preview`);
  }
  return suffix;
}

function gigabytesIn(settings: Fields): Pick<ResourceType, "gigabytes"> {
  if (!settings.has("gigabytes")) return {};
  const gigabytes = settings.section("gigabytes");
  const sizes = gigabytes.positives("sizes").sort((one, other) => one - other);
  const usual = gigabytes.has("usual") ? { usual: gigabytes.positive("usual") } : {};
  return { gigabytes: { sizes: [...new Set(sizes)], ...usual } };
}

function keeperIn(fields: Fields, { offers }: Offered): Pick<ResourceType, "keeper"> {
  if (!fields.has("keeper")) return {};
  const keeper = fields.text("keeper");
  if (offers.has(keeper)) return { keeper };
  throw new Unreadable(
    `${fields.pathOf("keeper")} is “${keeper}”, and ${fields.pathOf("places")} does not have it`,
  );
}

export function resourceTypeIn(id: string, fields: Fields, places: Places): ResourceType {
  const offered = offeredIn(id, fields, places);
  return {
    ...offered,
    suffix: suffixIn(fields),
    ...(fields.has("loss") ? { loss: fields.text("loss") } : {}),
    ...gigabytesIn(fields.section("settings")),
    ...keeperIn(fields, offered),
  };
}

export const inOrder = <T extends Type>(types: readonly T[]): ReadonlyMap<string, T> =>
  new Map(
    [...types]
      .sort((one, other) => one.order - other.order || (one.name < other.name ? -1 : 1))
      .map((type) => [type.id, type]),
  );
