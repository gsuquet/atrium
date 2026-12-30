import type { Audience, Place, Privacy } from "./description.ts";
import { called } from "./owners.ts";

export const privacyNames: Record<Privacy, string> = {
  home: "Only at home",
  private: "Private",
  public: "Public",
};

export const peopleOf = (audience: Audience, owner: string): string =>
  ({
    projects: `the other projects of ${called(owner)}`,
    platform: "everyone on the platform",
    "sign-in": "everyone who signs in",
    internet: "everyone on the internet",
    nobody: "nobody",
  })[audience];

export const lower = (text: string) =>
  /^(Git\b|[A-Z]{2})/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
export const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const oneOf = (text: string) => `${/^[aeio]/i.test(text) ? "an" : "a"} ${lower(text)}`;

export const list = (items: readonly string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export const agree = (items: readonly unknown[], one: string, many: string) =>
  items.length === 1 ? one : many;

export const onPlace = (place: Pick<Place, "home" | "name">) =>
  place.home ? lower(place.name) : `on ${place.name}`;

export const cents = (amount: number) => Math.round(amount * 100) / 100;
export const euros = (amount: number) => `€${cents(amount)}`;
export const monthly = (amount: number) => (amount > 0 ? `About ${euros(amount)} a month` : "€0");

const longestName = 32;

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, longestName)
    .replace(/^-|-$/g, "");

export function nameFault(
  name: string,
  example: string,
  taken: (name: string) => string | undefined,
): string | undefined {
  if (!name) return `Write a name, for example ${example}.`;
  if (!/^[a-z0-9-]+$/.test(name) || /^-|--|-$/.test(name)) {
    return `Use small letters, numbers and dashes. Try ${slug(name) || example}.`;
  }
  if (name.length > longestName) return `Use ${longestName} characters or fewer.`;
  return taken(name);
}

export const namesIn = (things: readonly { name: string }[]) =>
  list(things.map(({ name }) => name));
