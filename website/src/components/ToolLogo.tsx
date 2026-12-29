import { Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import "./ToolLogo.css";

const logos = [
  "argo-cd",
  "cilium",
  "github-actions",
  "kubernetes",
  "renovate",
  "talos",
  "terraform",
];

const icons: Record<string, IconName> = {
  "cert-manager": "badge-check",
  "external-secrets": "key-round",
  github: "github",
};

export function ToolLogo(props: { tool: string }) {
  return (
    <Show
      when={logos.includes(props.tool)}
      fallback={<Icon name={icons[props.tool] ?? "package"} />}
    >
      <img class="tool-logo" src={`/tools/${props.tool}.svg`} alt="" width="24" height="24" />
    </Show>
  );
}
