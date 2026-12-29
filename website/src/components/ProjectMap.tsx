import { createMemo, For, Show } from "solid-js";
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
  height: number;
}

interface MapContent {
  addresses: readonly MapBox[];
  columns: readonly (readonly MapBox[])[];
  links: readonly { from: string; to: string }[];
}

const across = {
  box: 76,
  between: 16,
  top: 46,
  bottom: 14,
  gap: 6,
  columnWidth: 240,
  narrowest: 780,
};
const down = { box: 96, gap: 34, side: 13, atOnce: 3, widths: [0, 74, 48, 31.4], narrowest: 320 };

const linesOf = (text: string, letters: number) =>
  (text.match(/[^\s-]+[\s-]*/g) ?? []).reduce(
    ({ lines, used }, part) => {
      const length = part.trimEnd().length;
      if (used + length <= letters) {
        return { lines, used: used + part.length };
      }
      const more = Math.ceil(length / letters);
      return {
        lines: lines + (used > 0 ? more : more - 1),
        used: part.length - (more - 1) * letters,
      };
    },
    { lines: 1, used: 0 },
  ).lines;

const wordsHeight = (name: string, small: string, width: number) =>
  linesOf(name, Math.floor(width / 9)) * 20 + linesOf(small, Math.floor(width / 7.5)) * 18;

const besideTheWords = { wide: 86, tall: 94, narrow: 22 };

const wideBoxHeight = ({ name, detail, status }: MapBox, width: number) => {
  const small = status && status.state !== "works" ? `${detail}, ${status.word}` : detail;
  return Math.max(across.box, wordsHeight(name, small, width - besideTheWords.wide) + 20);
};

const tallBoxHeight = ({ name, detail, status }: MapBox, count: number) => {
  const width = ((down.widths[count] ?? 0) / 100) * down.narrowest;
  const small = status?.word ?? detail;
  return count > 1
    ? wordsHeight(name, small, width - besideTheWords.narrow) + 44
    : wordsHeight(name, small, width - besideTheWords.tall) + 18;
};

export function layOut(content: MapContent) {
  const columns = [content.addresses, ...content.columns].filter(({ length }) => length > 0);

  const left = content.addresses.length > 0 ? 0 : 2;
  const width = (98 - left - across.gap * (columns.length - 1)) / columns.length;
  const minWidth = columns.length * across.columnWidth;
  const rows = Math.max(...columns.map(({ length }) => length), 1);
  const wideBox = Math.max(
    across.box,
    ...columns
      .flat()
      .map((box) => wideBoxHeight(box, (width / 100) * Math.max(minWidth, across.narrowest))),
  );
  const wideRow = wideBox + across.between;
  const wideArea = (column: readonly MapBox[], at: number, row: number): Area => ({
    left: left + at * (width + across.gap),
    top: across.top + ((rows - column.length) * wideRow) / 2 + row * wideRow,
    width,
    height: wideBox,
  });

  const shownDown = (column: readonly MapBox[]) => {
    if (column.length <= down.atOnce) {
      return column;
    }
    const first = column
      .toSorted((a, b) => Number(needsALook(b.status)) - Number(needsALook(a.status)))
      .slice(0, down.atOnce - 1);
    return column.filter((box) => first.includes(box));
  };
  const steps = columns.map((column) => {
    const shown = shownDown(column);
    const count = Math.min(column.length, down.atOnce);
    return {
      column,
      shown,
      count,
      height: Math.max(down.box, ...shown.map((box) => tallBoxHeight(box, count))),
    };
  });
  const tallTop = (at: number) =>
    steps.slice(0, at).reduce((top, { height }) => top + height + down.gap, 0);
  const tallArea = (at: number, count: number, height: number, place: number): Area => {
    const boxWidth = down.widths[count] ?? 0;
    const step = count > 1 ? (100 - boxWidth) / (count - 1) : 0;
    return {
      left: count > 1 ? place * step : down.side,
      top: tallTop(at),
      width: boxWidth,
      height,
    };
  };

  const boxes = steps.flatMap(({ column, shown, count, height }, at) =>
    column.map((box, row) => ({
      box,
      at,
      isAddress: at === 0 && content.addresses.length > 0,
      uses: content.links
        .filter(({ from, to }) => from === box.name && columns.flat().some((b) => b.name === to))
        .map(({ to }) => to),
      wide: wideArea(column, at, row),
      tall: shown.includes(box) ? tallArea(at, count, height, shown.indexOf(box)) : undefined,
    })),
  );

  const more = steps.flatMap(({ column, shown, count, height }, at) => {
    const hidden = column.filter((box) => !shown.includes(box));
    return hidden.length > 0
      ? [
          {
            count: hidden.length,
            needsALook: hidden.some(({ status }) => needsALook(status)),
            tall: tallArea(at, count, height, count - 1),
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
    const half = wideBox / 2;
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
    const bottom = from.top + from.height;
    if (from.top === to.top) {
      return `M${x} ${from.top + from.height / 2}H${toX}`;
    }
    if (to.top - bottom > down.gap) {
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
      height: across.top + rows * wideRow + across.bottom - 8,
      minWidth,
      wallLeft: content.addresses.length > 0 ? width + across.gap / 2 : 0,
      lines: links.map(({ start, end }) => wideLine(start.wide, end.wide)),
      arrows: [
        ...new Set(links.filter(({ start, end }) => end.at > start.at).map(({ end }) => end.wide)),
      ].map(({ left, top }) => ({ left, top: top + wideBox / 2 })),
    },
    tall: {
      height: tallTop(steps.length) - down.gap,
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
            <For each={layout().boxes} keyed={({ box }) => box.name}>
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
