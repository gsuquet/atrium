import { expect, it } from "vitest";
import { readDocuments } from "./description.ts";
import type { Document } from "./documents.ts";
import { documents } from "./example.test-support.ts";
import { type Needs, whereItRuns } from "./places.ts";

const base = documents().get("platform.yaml") as Document;
const find = (needs: Partial<Needs>, first = "cheapest") => {
  const { platform } = readDocuments(documents({ "platform.yaml": { ...base, first } }));
  if (!platform) throw new Error("no platform");
  const { possible, impossible } = whereItRuns(platform, { types: [], ...needs });
  return {
    possible: possible.map(({ place, why }) => [place.id, why]),
    impossible: impossible.map(({ place, why }) => [place.id, why]),
  };
};

it("keeps at home what must stay there", () => {
  expect(find({ stayHome: true })).toEqual({
    possible: [["home", "It must stay at home"]],
    impossible: [
      ["cloud", "It would leave your home"],
      ["paid", "It would leave your home"],
    ],
  });
});

it("keeps at home what reaches devices there", () => {
  expect(find({ devices: true }).possible).toEqual([
    ["home", "Only your home can reach your devices"],
  ]);
});

it("puts it beside the project it talks to, even where that costs more", () => {
  expect(find({ beside: { place: "paid", project: "shop" }, types: ["web-app"] }).possible).toEqual(
    [
      ["paid", "shop runs there, so they talk privately"],
      ["cloud", "It talks to shop over the internet"],
      ["home", "It talks to shop over the internet"],
    ],
  );
});

it("puts at home what is only for you, because it costs nothing", () => {
  expect(find({ onlyMe: true }).possible[0]).toEqual([
    "home",
    "It costs nothing, and only you use it",
  ]);
});

it("takes the cheapest that people can reach from anywhere", () => {
  expect(find({ types: ["web-app"] }).possible).toEqual([
    ["cloud", "The cheapest that people can reach from anywhere"],
    ["paid", "It costs more"],
    ["home", "It stops when your internet does"],
  ]);
});

it("prefers another place to home for a ready-made image that others reach, even if it costs more", () => {
  expect(find({ image: true, types: ["service"] })).toEqual({
    possible: [
      ["paid", "The cheapest that people can reach from anywhere"],
      ["home", "It stops when your internet does"],
    ],
    impossible: [["cloud", "It does not run ready-made images yet"]],
  });
});

it("does not say that something free costs more", () => {
  expect(find({ types: [] }).possible[1]?.[1]).toBe("People can reach it from anywhere");
});

it("starts with home when the platform says so", () => {
  expect(find({ types: ["web-app"] }, "home").possible[0]).toEqual([
    "home",
    "The platform prefers home",
  ]);
});

it("says that no place is possible when none is", () => {
  expect(
    find({ stayHome: true, beside: { place: "cloud", project: "shop" } }).possible,
  ).toHaveLength(1);
  const { platform } = readDocuments(
    documents({
      "platform.yaml": {
        ...base,
        places: { cloud: { name: "Cloudflare", offers: { service: 0 } } },
      },
    }),
  );
  if (!platform) throw new Error("no platform");
  expect(whereItRuns(platform, { types: ["database"] })).toMatchObject({
    possible: [],
    impossible: [{ why: "It has no database yet" }],
  });
});

it("counts what is likely to run there, and puts the cheaper place first", () => {
  const dear = { name: "Dear", offers: { "web-app": 5 } };
  const cheap = { name: "Cheap", offers: { "web-app": 1 } };
  const { platform } = readDocuments(
    documents({ "platform.yaml": { ...base, places: { dear, cheap } } }),
  );
  if (!platform) throw new Error("no platform");
  const { possible } = whereItRuns(platform, { types: [], likely: ["web-app"] });
  expect(possible.map(({ place, cost }) => [place.id, cost])).toEqual([
    ["cheap", 1],
    ["dear", 5],
  ]);
});
