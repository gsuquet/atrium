import { type IconName, icons } from "./icons.ts";

const solid: readonly IconName[] = ["cloudflare", "github", "google-cloud"];

export function Icon(props: { name: IconName; size?: number }) {
  return (
    <svg
      class={["icon", { solid: solid.includes(props.name) }]}
      width={props.size ?? 20}
      height={props.size ?? 20}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d={icons[props.name]} />
    </svg>
  );
}
