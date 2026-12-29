import type { Audience, ComponentType, Place, Privacy, ResourceType, Type } from "./description.ts";

export const typeNames: Record<Type, string> = {
  "web-app": "Web app",
  service: "Service",
  "background-job": "Background job",
  "scheduled-task": "Scheduled task",
  database: "Database",
  "file-storage": "File storage",
  queue: "Queue",
  cache: "Cache",
};

export const typeHints: Record<ComponentType | ResourceType, string> = {
  "web-app": "People open it in a browser.",
  service: "Other components or programs call it.",
  "background-job": "It works all the time, and nobody calls it.",
  "scheduled-task": "It runs at set times, then stops.",
  database: "For data your components read and change.",
  "file-storage": "For photos, documents and other files.",
  queue: "For work that can wait.",
  cache: "For answers you want fast. It can be lost.",
};

export const privacyNames: Record<Privacy, string> = {
  home: "Only at home",
  private: "Private",
  public: "Public",
};

export const audienceNames: Record<Audience, string> = {
  projects: "My other projects",
  platform: "Everyone on the platform",
  "sign-in": "The internet, with a sign-in",
  internet: "The internet",
  nobody: "Nobody, close it",
};

const audiencePeople: Record<Audience, string> = {
  projects: "your other projects",
  platform: "everyone on the platform",
  "sign-in": "everyone who signs in",
  internet: "everyone on the internet",
  nobody: "nobody",
};

export const peopleOf = (audience: Audience) => audiencePeople[audience];

export const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export const list = (items: readonly string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export const onPlace = (place: Place) => (place.home ? lower(place.name) : `on ${place.name}`);

export const euros = (amount: number) => `€${amount}`;

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function nameFault(
  name: string,
  example: string,
  taken: (name: string) => boolean,
): string | undefined {
  if (!name) return `Write a name, for example ${example}.`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
    return `Use small letters, numbers and dashes. Try ${slug(name) || example}.`;
  }
  if (name.length > 32) return "Use 32 characters or fewer.";
  if (taken(name)) return `${name} exists already. Choose another name.`;
  return undefined;
}
