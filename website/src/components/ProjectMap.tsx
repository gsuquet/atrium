import { createMemo, For, Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import { type Area, layOut, type MapContent } from "./layOut.ts";
import { Press } from "./Press.tsx";
import { needsALook, StatusShape } from "./StatusMark.tsx";
import "./layers.css";
import "./ProjectMap.css";

const rem = (pixels: number) => `${pixels / 16}rem`;

const place = (kind: "wide" | "tall", area?: Area) =>
  area && {
    [`--${kind}-left`]: `${area.left}%`,
    [`--${kind}-top`]: rem(area.top),
    [`--${kind}-width`]: `${area.width}%`,
    [`--${kind}-box`]: rem(area.height),
  };

function Lines(props: { class: string; height: number; lines: readonly string[] }) {
  return (
    <svg
      class={["lines", props.class]}
      viewBox={`0 0 100 ${props.height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={props.lines.join("")} />
    </svg>
  );
}

export function ProjectMap(props: MapContent & { title: string; moreHref: string }) {
  const layout = createMemo(() => layOut(props));
  return (
    <div class="project-map">
      <div class="around">
        <div
          class="paper"
          style={{
            "--wide-height": rem(layout().wide.height),
            "--wide-min": rem(layout().wide.minWidth),
            "--tall-height": rem(layout().tall.height),
          }}
        >
          <div class="wall" aria-hidden="true" style={{ left: `${layout().wide.wallLeft}%` }}>
            {props.title}
          </div>
          <Show when={props.addresses.length > 0}>
            <span class="wall-outside" aria-hidden="true">
              Endpoints
            </span>
          </Show>
          <Lines class="wide" height={layout().wide.height} lines={layout().wide.lines} />
          <Lines class="tall" height={layout().tall.height} lines={layout().tall.lines} />
          <For each={layout().wide.arrows}>
            {({ left, top, back }) => (
              <svg
                class={["arrow", { back }]}
                width="10"
                height="12"
                viewBox="0 0 10 12"
                aria-hidden="true"
                style={{ left: `${left}%`, top: rem(top) }}
              >
                <path d="M1 1l8 5-8 5Z" />
              </svg>
            )}
          </For>
          <ul aria-label={props.title}>
            <For each={layout().boxes} keyed={({ box }) => box.id}>
              {(placed) => (
                <li
                  class={{ "only-wide": !placed().tall }}
                  style={{ ...place("wide", placed().wide), ...place("tall", placed().tall) }}
                >
                  <Press
                    {...placed().box}
                    class={[
                      "map-box",
                      {
                        address: placed().isAddress,
                        inside: !placed().isAddress,
                        coral: needsALook(placed().box.status),
                        narrow: (placed().tall?.width ?? 100) < 50,
                      },
                    ]}
                  >
                    <Icon name={placed().box.icon} />
                    <span class="words">
                      <strong>{placed().box.name}</strong>
                      <small>
                        <span class={{ detail: Boolean(placed().box.status) }}>
                          {placed().box.detail}
                        </span>
                        <Show when={placed().box.status}>
                          {(status) => (
                            <span class={{ works: status().state === "works" }}>
                              <span class="comma">, </span>
                              {status().word}
                            </span>
                          )}
                        </Show>
                        <Show when={placed().uses.length > 0}>
                          <span class="unseen">, uses {placed().uses.join(", ")}</span>
                        </Show>
                      </small>
                    </span>
                    <Show when={placed().box.status}>
                      {(status) => <StatusShape state={status().state} />}
                    </Show>
                  </Press>
                </li>
              )}
            </For>
            <For each={layout().more} keyed={false}>
              {(more) => (
                <li class="only-drawn" style={place("tall", more().tall)}>
                  <a
                    class={["map-box", "inside", "narrow", { coral: more().needsALook }]}
                    href={props.moreHref}
                  >
                    <Icon name="layers" />
                    <span class="words">
                      <strong>{more().count} more</strong>
                      <small>See Components</small>
                    </span>
                  </a>
                </li>
              )}
            </For>
          </ul>
        </div>
      </div>
    </div>
  );
}
