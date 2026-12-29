import type { IconName } from "./icons.ts";
import type { PressTarget } from "./Press.tsx";
import { needsALook, type Status } from "./StatusMark.tsx";

export type MapBox = {
  id: string;
  name: string;
  detail: string;
  icon: IconName;
  status?: Status;
} & PressTarget;

export interface Area {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MapContent {
  addresses: readonly MapBox[];
  columns: readonly (readonly MapBox[])[];
  links: readonly { from: string; to: string }[];
}

const across = {
  box: 76,
  between: 16,
  top: 46,
  gap: 6,
  columnWidth: 240,
  narrowest: 964,
  lane: 6,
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

const tallBoxHeight = ({ name, detail, status }: MapBox, count: number, room: number) => {
  const width = ((down.widths[count] ?? 0) / 100) * room * down.narrowest;
  const small = status?.word ?? detail;
  return count > 1
    ? wordsHeight(name, small, width - besideTheWords.narrow) + 44
    : wordsHeight(name, small, width - besideTheWords.tall) + 18;
};

export function layOut(content: MapContent) {
  const columns = [content.addresses, ...content.columns].filter(({ length }) => length > 0);

  const left = content.addresses.length > 0 ? 0 : 2;
  const width = (98 - left - across.gap * (columns.length - 1)) / columns.length;
  const all = columns.flat();
  const minWidth = columns.length * across.columnWidth;
  const rows = Math.max(...columns.map(({ length }) => length), 1);
  const wideBox = Math.max(
    across.box,
    ...all.map((box) => wideBoxHeight(box, (width / 100) * Math.max(minWidth, across.narrowest))),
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
  const stepOf = (id: string) => columns.findIndex((column) => column.some((box) => box.id === id));
  const farLinks = content.links.filter(({ from, to }) => {
    const [start, end] = [stepOf(from), stepOf(to)];
    return start >= 0 && end >= 0 && Math.abs(end - start) > 1;
  }).length;
  const gutter = farLinks > 0 ? Math.min(3 + farLinks * 2, 15) : 0;
  const besideGutter = (100 - gutter) / 100;

  const steps = columns.map((column) => {
    const shown = shownDown(column);
    const count = Math.min(column.length, down.atOnce);
    return {
      column,
      shown,
      count,
      height: Math.max(down.box, ...shown.map((box) => tallBoxHeight(box, count, besideGutter))),
    };
  });
  const tallTop = (at: number) =>
    steps.slice(0, at).reduce((top, { height }) => top + height + down.gap, 0);
  const tallArea = (at: number, count: number, height: number, place: number): Area => {
    const boxWidth = down.widths[count] ?? 0;
    const step = count > 1 ? (100 - boxWidth) / (count - 1) : 0;
    return {
      left: gutter + (count > 1 ? place * step : down.side) * besideGutter,
      top: tallTop(at),
      width: boxWidth * besideGutter,
      height,
    };
  };

  const boxes = steps.flatMap(({ column, shown, count, height }, at) =>
    column.map((box, row) => ({
      box,
      at,
      isAddress: at === 0 && content.addresses.length > 0,
      uses: content.links
        .filter(({ from }) => from === box.id)
        .flatMap(({ to }) => all.filter(({ id }) => id === to).map(({ name }) => name)),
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

  const linked = content.links.flatMap(({ from, to }) => {
    const start = boxes.find(({ box }) => box.id === from);
    const end = boxes.find(({ box }) => box.id === to);
    return start && end && start !== end ? [{ start, end }] : [];
  });
  const isFar = ({ start, end }: (typeof linked)[number]) => Math.abs(end.at - start.at) > 1;
  const links = [
    ...linked.filter((link) => !isFar(link)).map((link) => ({ ...link, lane: undefined })),
    ...linked.filter(isFar).map((link, lane) => ({ ...link, lane })),
  ];

  const lowestBox = across.top + rows * wideRow - across.between;

  const wideLine = (from: Area, to: Area, lane?: number) => {
    const half = wideBox / 2;
    const y = from.top + half;
    const toY = to.top + half;
    if (from.left === to.left) {
      const x = from.left + width;
      return Math.abs(to.top - from.top) > wideRow
        ? `M${x} ${y}C${x + 3} ${y} ${x + 3} ${toY} ${x} ${toY}`
        : `M${x - width / 2} ${Math.min(y, toY) + half}V${Math.max(y, toY) - half}`;
    }
    const way = to.left > from.left ? 1 : -1;
    const x = way > 0 ? from.left + width : from.left;
    const toX = way > 0 ? to.left : to.left + width;
    if (lane === undefined) {
      const bend = (toX - x) / 2;
      return `M${x} ${y}C${x + bend} ${y} ${toX - bend} ${toY} ${toX} ${toY}`;
    }
    const aside = way * across.gap * (0.3 + 0.15 * (lane % 3));
    const [out, back] = [x + aside, toX - aside];
    const floor = lowestBox + 10 + lane * across.lane;
    return `M${x} ${y}C${out} ${y} ${out} ${y} ${out} ${y + 16}V${floor - 12}C${out} ${floor} ${out} ${floor} ${out + way} ${floor}H${back - way}C${back} ${floor} ${back} ${floor} ${back} ${floor - 12}V${toY + 16}C${back} ${toY} ${back} ${toY} ${toX} ${toY}`;
  };

  const tallLine = (from: Area, to: Area, lane?: number) => {
    const x = from.left + from.width / 2;
    const toX = to.left + to.width / 2;
    if (from.top === to.top) {
      const y = from.top + from.height;
      return Math.abs(toX - x) > from.width * 1.5
        ? `M${x} ${y}C${x} ${y + 20} ${toX} ${y + 20} ${toX} ${y}`
        : `M${Math.min(x, toX) + from.width / 2} ${y - from.height / 2}H${Math.max(x, toX) - from.width / 2}`;
    }
    const way = to.top > from.top ? 1 : -1;
    const y = way > 0 ? from.top + from.height : from.top;
    const toY = way > 0 ? to.top : to.top + to.height;
    if (lane === undefined) {
      const bend = way * down.gap * 0.7;
      return `M${x} ${y}C${x} ${y + bend} ${toX} ${toY - bend} ${toX} ${toY}`;
    }
    const side = ((lane + 1) * gutter) / (farLinks + 1);
    const turn = way * down.gap;
    return `M${x} ${y}C${x} ${y + turn} ${side} ${y} ${side} ${y + turn}V${toY - turn}C${side} ${toY} ${toX} ${toY - turn} ${toX} ${toY}`;
  };

  return {
    boxes,
    more,
    wide: {
      height: lowestBox + across.between + 6 + farLinks * across.lane,
      minWidth,
      wallLeft: content.addresses.length > 0 ? width + across.gap / 2 : 0,
      lines: links.map(({ start, end, lane }) => wideLine(start.wide, end.wide, lane)),
      arrows: links
        .filter(({ start, end }) => end.at !== start.at)
        .map(({ start, end }) => {
          const back = end.at < start.at;
          return {
            left: back ? end.wide.left + width : end.wide.left,
            top: end.wide.top + wideBox / 2,
            back,
          };
        }),
    },
    tall: {
      height: Math.max(tallTop(steps.length) - down.gap, 0),
      lines: links.flatMap(({ start, end, lane }) =>
        start.tall && end.tall ? [tallLine(start.tall, end.tall, lane)] : [],
      ),
    },
  };
}
