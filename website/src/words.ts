import { type Audience, called, euros, peopleOf, upper } from "@atrium/core";

export { euros, list, lower, onPlace, privacyNames, upper } from "@atrium/core";

export const aMonth = (cost: number) => `${cost > 0 ? "About " : ""}${euros(cost)} a month`;

export const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount} ${amount === 1 ? one : many}`;

export const by = (person: string, me: string) => (person === me ? "you" : called(person));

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

const dayOf = (at: string) => {
  const days = daysAgo(at);
  if (days <= 0) return "Today";
  return days === 1 ? "Yesterday" : when(at);
};

export const byDay = <T extends { at: string }>(runs: readonly T[]) =>
  [...Map.groupBy(runs, ({ at }) => dayOf(at))].map(([title, all]) => ({ title, runs: all }));

export const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

export const audienceWords = (audience: Audience, owner: string) =>
  upper(peopleOf(audience, owner));

export const tabTitle = (tab: string, page: string, first = "Overview") =>
  tab === first ? page : `${tab}, ${page}`;
