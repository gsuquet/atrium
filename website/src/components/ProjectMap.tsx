import { For, Show } from "solid-js";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { Press, type PressTarget } from "./Press.tsx";
import { needsALook, type Status, StatusShape } from "./StatusMark.tsx";
import "./layers.css";
import "./ProjectMap.css";

export type MapBox = {
  name: string;
  detail: string;
  icon: IconName;
  status?: Status;
} & PressTarget;

interface Area {
  left: number;
  top: number;
  width: number;
}

interface MapContent {
  addresses: readonly MapBox[];
  columns: readonly (readonly MapBox[])[];
  links: readonly { from: string; to: string }[];
}

const across = { box: 76, row: 92, top: 46, bottom: 52, gap: 6, columnWidth: 200 };
const down = { box: 96, gap: 34, side: 13, atOnce: 3, widths: [0, 74, 48, 31.4] };

export function layOut(content: MapContent) {
  const columns = [content.addresses, ...content.columns].filter(({ length }) => length > 0);

  const width = (98 - across.gap * (columns.length - 1)) / columns.length;
  const rows = Math.max(...columns.map(({ length }) => length), 1);
  const wideHeight = across.bottom + rows * across.row;
  const wideArea = (column: readonly MapBox[], at: number, row: number): Area => ({
    left: at * (width + across.gap),
    top: across.top + ((rows - column.length) * across.row) / 2 + row * across.row,
    width,
  });

  const tallTop = (at: number) => at * (down.box + down.gap);
  const tallHeight = tallTop(columns.length) - down.gap;
  const tallArea = (count: number, at: number, place: number): Area => {
    const boxWidth = down.widths[count] ?? 0;
    const step = count > 1 ? (100 - boxWidth) / (count - 1) : 0;
    return { left: count > 1 ? place * step : down.side, top: tallTop(at), width: boxWidth };
  };
  const shownDown = (column: readonly MapBox[]) =>
    column.length <= down.atOnce
      ? column
      : column
          .toSorted((a, b) => Number(needsALook(b.status)) - Number(needsALook(a.status)))
          .slice(0, down.atOnce - 1);

  const boxes = columns.flatMap((column, at) => {
    const shown = shownDown(column);
    const inOrder = column.filter((box) => shown.includes(box));
    const count = Math.min(column.length, down.atOnce);
    return column.map((box, row) => ({
      box,
      at,
      isAddress: at === 0 && content.addresses.length > 0,
      wide: wideArea(column, at, row),
      tall: shown.includes(box) ? tallArea(count, at, inOrder.indexOf(box)) : undefined,
    }));
  });

  const more = columns.flatMap((column, at) => {
    const hidden = column.filter((box) => !shownDown(column).includes(box));
    return hidden.length > 0
      ? [
          {
            count: hidden.length,
            needsALook: hidden.some(({ status }) => needsALook(status)),
            tall: tallArea(down.atOnce, at, down.atOnce - 1),
          },
        ]
      : [];
  });

  const links = content.links.flatMap(({ from, to }) => {
    const start = boxes.find(({ box }) => box.name === from);
    const end = boxes.find(({ box }) => box.name === to);
    return start && end ? [{ start, end }] : [];
  });

  const wideLine = (from: Area, to: Area) => {
    const half = across.box / 2;
    if (from.left === to.left) {
      const way = to.top > from.top ? 1 : -1;
      const x = from.left + from.width / 2;
      return `M${x} ${from.top + half + half * way}V${to.top + half - half * way}`;
    }
    const x = from.left + from.width;
    const bend = (to.left - x) / 2;
    return `M${x} ${from.top + half}C${x + bend} ${from.top + half} ${to.left - bend} ${to.top + half} ${to.left} ${to.top + half}`;
  };

  const tallLine = (from: Area, to: Area) => {
    const x = from.left + from.width / 2;
    const toX = to.left + to.width / 2;
    const bottom = from.top + down.box;
    if (from.top === to.top) {
      return `M${x} ${from.top + down.box / 2}H${toX}`;
    }
    if (to.top - from.top > down.box + down.gap) {
      const side = down.side / 2;
      return `M${x} ${bottom}C${x} ${bottom + down.gap} ${side} ${bottom} ${side} ${bottom + down.gap}V${to.top - down.gap}C${side} ${to.top} ${toX} ${to.top - down.gap} ${toX} ${to.top}`;
    }
    const bend = down.gap * 0.7;
    return `M${x} ${bottom}C${x} ${bottom + bend} ${toX} ${to.top - bend} ${toX} ${to.top}`;
  };

  return {
    boxes,
    more,
    wide: {
      height: wideHeight,
      minWidth: columns.length * across.columnWidth,
      wallLeft: content.addresses.length > 0 ? width + across.gap / 2 : 0,
      lines: links.map(({ start, end }) => wideLine(start.wide, end.wide)),
      arrows: [
        ...new Set(links.filter(({ start, end }) => end.at > start.at).map(({ end }) => end.wide)),
      ].map(({ left, top }) => ({ left, top: top + across.box / 2 })),
    },
    tall: {
      height: tallHeight,
      lines: links.flatMap(({ start, end }) =>
        start.tall && end.tall ? [tallLine(start.tall, end.tall)] : [],
      ),
    },
  };
}

const rem = (pixels: number) => `${pixels / 16}rem`;

const place = (kind: "wide" | "tall", area?: Area) =>
  area && {
    [`--${kind}-left`]: `${area.left}%`,
    [`--${kind}-top`]: rem(area.top),
    [`--${kind}-width`]: `${area.width}%`,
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
  const layout = () => layOut(props);
  return (
    <div class="project-map">
      <div
        class="paper"
        style={{
          "--wide-height": rem(layout().wide.height),
          "--wide-min": `${layout().wide.minWidth}px`,
          "--tall-height": rem(layout().tall.height),
        }}
      >
        <div class="wall" aria-hidden="true" style={{ left: `${layout().wide.wallLeft}%` }}>
          {props.title}
        </div>
        <Show when={props.addresses.length > 0}>
          <span class="wall-outside" aria-hidden="true">
            Addresses
          </span>
        </Show>
        <Lines class="wide" height={layout().wide.height} lines={layout().wide.lines} />
        <Lines class="tall" height={layout().tall.height} lines={layout().tall.lines} />
        <For each={layout().wide.arrows}>
          {({ left, top }) => (
            <svg
              class="arrow"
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
          <For each={layout().boxes}>
            {({ box, isAddress, wide, tall }) => (
              <li
                class={{ "only-wide": !tall }}
                style={{ ...place("wide", wide), ...place("tall", tall) }}
              >
                <Press
                  {...box}
                  class={[
                    "map-box",
                    {
                      address: isAddress,
                      inside: !isAddress,
                      coral: needsALook(box.status),
                      narrow: tall && tall.width < 40,
                    },
                  ]}
                >
                  <Icon name={box.icon} />
                  <span class="words">
                    <strong>{box.name}</strong>
                    <small>
                      <span class={{ detail: Boolean(box.status) }}>{box.detail}</span>
                      <Show when={box.status}>
                        {(status) => (
                          <>
                            <span class="unseen">, </span>
                            <span class="word">{status().word}</span>
                          </>
                        )}
                      </Show>
                    </small>
                  </span>
                  <Show when={box.status}>
                    {(status) => <StatusShape state={status().state} />}
                  </Show>
                </Press>
              </li>
            )}
          </For>
          <For each={layout().more}>
            {({ count, needsALook: look, tall }) => (
              <li class="only-tall" style={place("tall", tall)}>
                <a class={["map-box", "inside", "narrow", { coral: look }]} href={props.moreHref}>
                  <Icon name="layers" />
                  <span class="words">
                    <strong>{count} more</strong>
                    <small>See Components</small>
                  </span>
                </a>
              </li>
            )}
          </For>
        </ul>
      </div>
    </div>
  );
}
