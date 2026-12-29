import type { Answers, Way } from "@atrium/core";
import { createEffect, createRoot, createSignal, flush } from "solid-js";

let here = Math.random();

export const isFromHere = () => history.state?.from === here;

const read = () => ({ path: location.pathname, search: location.search });

const [address, setAddress] = createRoot(() => createSignal(read()));

export { address };

const listeners = new Set<() => void>();

export function onArrival(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function arrive(stay = false) {
  setAddress(read());
  flush();
  if (stay) return;
  for (const listener of listeners) listener();
}

let pressed: Element | null | undefined;

export function leave() {
  pressed = document.activeElement;
}

export function mayTakeTheFocus() {
  const now = document.activeElement;
  return pressed !== undefined && (now === document.body || now === pressed);
}

export function go(href: string, { replace = false, stay = false } = {}) {
  if (replace) history.replaceState({ from: here }, "", href);
  else history.pushState({ from: here }, "", href);
  leave();
  arrive(stay);
  if (!stay) scrollTo(0, 0);
}

function comeBack() {
  leave();
  arrive();
}

function comeBackAsItWas({ persisted }: PageTransitionEvent) {
  if (!persisted) return;
  here = Math.random();
  comeBack();
}

function follow(event: MouseEvent) {
  const { target, button, ctrlKey, metaKey, shiftKey, altKey, defaultPrevented } = event;
  if (defaultPrevented || button !== 0 || ctrlKey || metaKey || shiftKey || altKey) return;
  const link = target instanceof Element ? target.closest("a") : null;
  if (!link?.href || link.target || link.hasAttribute("download")) return;
  const { origin, pathname, search, hash } = new URL(link.href);
  if (origin !== location.origin || pathname.startsWith("/api/")) return;
  event.preventDefault();
  go(`${pathname}${search}${hash}`);
}

export function listenToLinks() {
  createEffect(
    () => undefined,
    () => {
      document.addEventListener("click", follow);
      addEventListener("popstate", comeBack);
      addEventListener("pageshow", comeBackAsItWas);
      return () => {
        document.removeEventListener("click", follow);
        removeEventListener("popstate", comeBack);
        removeEventListener("pageshow", comeBackAsItWas);
      };
    },
  );
}

export type Params = Readonly<Record<string, string>>;

function part(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}

export function match(pattern: string, path: string): Params | undefined {
  const wanted = pattern.split("/");
  const found = path.replace(/(?<=.)\/$/, "").split("/");
  if (wanted.length !== found.length) return undefined;
  const params: Record<string, string> = {};
  for (const [index, name] of wanted.entries()) {
    const value = part(found[index] ?? "");
    if (value === undefined) return undefined;
    if (name.startsWith(":")) params[name.slice(1)] = value;
    else if (name !== value) return undefined;
  }
  return params;
}

const listMark = "[]";

export function answersIn(search: string): Answers {
  const answers: Record<string, string | string[]> = {};
  for (const [name, value] of new URLSearchParams(search)) {
    if (!name.endsWith(listMark)) {
      answers[name] = value;
      continue;
    }
    const key = name.slice(0, -listMark.length);
    const before = answers[key];
    answers[key] = [...(Array.isArray(before) ? before : []), ...(value ? [value] : [])];
  }
  return answers;
}

export function searchFor(answers: Answers): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(answers)) {
    if (typeof value === "string") search.append(key, value);
    else if (value.length === 0) search.append(`${key}${listMark}`, "");
    else for (const item of value) search.append(`${key}${listMark}`, item);
  }
  return search.size > 0 ? `?${search}` : "";
}

const at = (...parts: string[]) => `/${parts.map(encodeURIComponent).join("/")}`;

export const hrefs = {
  path: ({ path, answers }: Pick<Way, "path"> & Partial<Way>) =>
    `${at("paths", path)}${searchFor(answers ?? {})}`,
  paths: () => at("paths"),
  change: (id: string) => at("changes", id),
  projects: () => at("projects"),
  project: (project: string, tab?: ProjectTab) => at("projects", project, ...(tab ? [tab] : [])),
  component: (project: string, name: string, tab?: ComponentTab) =>
    at("projects", project, "components", name, ...(tab ? [tab] : [])),
  resource: (project: string, name: string) => at("projects", project, "resources", name),
  endpoint: (project: string, address: string) => at("projects", project, "endpoints", address),
  settings: (project: string) => at("projects", project, "settings"),
  activity: (project?: string) => `${at("activity")}${searchFor(project ? { project } : {})}`,
  platform: (tab?: PlatformTab) => at("platform", ...(tab ? [tab] : [])),
  place: (id: string) => at("platform", "places", id),
  person: (name: string) => at("platform", "people", name),
};

export type ProjectTab = "components" | "cost" | "changes";
export type PlatformTab = "types" | "rules" | "access";
type ComponentTab = "versions" | "connections" | "changes";
