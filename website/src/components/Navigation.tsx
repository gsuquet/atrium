import { For } from "solid-js";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import "./Navigation.css";

const sections = [
  { name: "Home", href: "/", icon: "house" },
  { name: "Paths", href: "/paths", icon: "waypoints" },
  { name: "Projects", href: "/projects", icon: "folder" },
  { name: "Platform", href: "/platform", icon: "layers" },
  { name: "Activity", href: "/activity", icon: "activity" },
] as const satisfies readonly { name: string; href: string; icon: IconName }[];

export type Section = (typeof sections)[number]["name"];

export function Navigation(props: {
  current?: Section;
  runsThePlatform?: boolean;
  onAPath?: boolean;
}) {
  const shown = () =>
    sections.filter(({ name }) => name !== "Platform" || props.runsThePlatform === true);
  return (
    <nav class={["navigation", { "on-a-path": props.onAPath }]} aria-label="Atrium">
      <For each={shown()}>
        {({ name, href, icon }) => (
          <a href={href} aria-current={name === props.current ? "page" : undefined}>
            <Icon name={icon} />
            {name}
          </a>
        )}
      </For>
    </nav>
  );
}
