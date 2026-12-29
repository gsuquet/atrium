import type { Audience, Privacy } from "@atrium/core";

export const euros = (amount: number) => `€${Math.round(amount * 100) / 100}`;

export const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount} ${amount === 1 ? one : many}`;

export const list = (items: readonly string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export const by = (person: string, me: string) => (person === me ? "you" : person);

const startOf = (moment: Date) =>
  new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime();

export function daysAgo(at: string, now = new Date()) {
  return Math.round((startOf(now) - startOf(new Date(at))) / 86_400_000);
}

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const shortDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const longDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export const hour = (at: string) => time.format(new Date(at));

export function when(at: string, now = new Date()) {
  const moment = new Date(at);
  if (now.getTime() - moment.getTime() < 60_000) return "just now";
  const days = daysAgo(at, now);
  if (days <= 0) return `at ${time.format(moment)}`;
  return days === 1 ? "yesterday" : shortDay.format(moment);
}

export const day = (date: string) => longDay.format(new Date(`${date.slice(0, 10)}T00:00:00Z`));

export const privacyWords: Record<Privacy, string> = {
  home: "Only at home",
  private: "Private",
  public: "Public",
};

export const audienceWords = (audience: Audience, owner: string) =>
  ({
    projects: `The other projects of ${owner}`,
    platform: "Everyone on the platform",
    "sign-in": "Everyone who signs in",
    internet: "Everyone on the internet",
    nobody: "Nobody",
  })[audience];
