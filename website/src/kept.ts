import { createEffect, createSignal } from "solid-js";

const isTexts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function find<T>(key: string, isRight: (value: unknown) => value is T, initial: T): T {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return isRight(found) ? found : initial;
  } catch {
    return initial;
  }
}

function keep(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

export const looks = ["As the device", "Light", "Dark"] as const;
export type Look = (typeof looks)[number];

const isLook = (value: unknown): value is Look => looks.some((look) => look === value);

export function createKept() {
  const [look, setLook] = createSignal<Look>(find("atrium-look", isLook, "As the device"));
  const [muted, setMuted] = createSignal(find("atrium-muted", isTexts, []));
  const [seen, setSeen] = createSignal(find("atrium-seen", isTexts, []));
  createEffect(look, (chosen) => {
    document.documentElement.style.colorScheme =
      chosen === "As the device" ? "" : chosen.toLowerCase();
  });
  return {
    look,
    muted,
    seen,
    setLook(chosen: Look) {
      setLook(chosen);
      keep("atrium-look", chosen);
    },
    setMuted(projects: string[]) {
      setMuted(projects);
      keep("atrium-muted", projects);
    },
    setSeen(notices: string[]) {
      setSeen(notices);
      keep("atrium-seen", notices);
    },
  };
}
