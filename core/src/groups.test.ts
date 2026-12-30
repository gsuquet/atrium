import { describe, expect, it } from "vitest";
import { readDocuments } from "./description.ts";
import type { Json } from "./documents.ts";
import { documents, shop, worldFor } from "./example.test-support.ts";
import { type Changes, limited, prepareAs, retired } from "./example-paths.test-support.ts";
import { noAnswer, tools } from "./example-tools.test-support.ts";
import { me, platform, prepare } from "./index.ts";
import { costsOf } from "./limits.ts";
import { peopleOf } from "./words.ts";

const workshop = "projects/workshop/project.yaml";
const ofMakers = { owner: "group:makers", members: {}, privacy: "private", runs: "paid" };
const makers: Changes = { "groups/makers.yaml": limited(2, 10), [workshop]: ofMakers };
const web = { type: "web-app", image: "a.example/b:1", runs: "paid" };
const as = (name: string) => ({ who: { name, agent: false }, now: "2026-12-29T12:00:00Z" });

describe("A project of a group", () => {
  it("is owned by everyone in the group, and by nobody else", () => {
    const rights = (who: string) => {
      const { mayRetire, mayChange, mayLook } = worldFor(who, makers);
      return [mayRetire("workshop"), mayChange("workshop"), mayLook("workshop")];
    };
    expect(rights("mia")).toEqual([true, true, true]);
    expect(rights("sam")).toEqual([false, false, false]);
  });

  it("gives a member the most that they have themselves or through a group", () => {
    const right = (who: string, members: Record<string, string>) => {
      const { mayChange, mayLook } = worldFor(who, {
        [`${shop}/project.yaml`]: { owner: "lea", members, privacy: "public", runs: "cloud" },
      });
      return [mayChange("shop"), mayLook("shop")];
    };
    expect(right("mia", { "group:makers": "change", mia: "look" })).toEqual([true, true]);
    expect(right("mia", { mia: "change", "group:makers": "look" })).toEqual([true, true]);
    expect(right("mia", { mia: "look", "group:makers": "change" })).toEqual([true, true]);
    expect(right("mia", { "group:makers": "look" })).toEqual([false, true]);
    expect(right("mia", { makers: "change" })).toEqual([false, false]);
    expect(right("lea", { "group:makers": "look" })).toEqual([true, true]);
  });

  it("counts for the group, and not for the people in it", () => {
    const world = worldFor("mia", { ...makers, "projects/workshop/components/bench.yaml": web });
    expect([world.owned("group:makers"), world.spent("group:makers")]).toEqual([1, 3]);
    expect([world.owned("mia"), world.spent("mia")]).toEqual([0, 0]);
  });

  it("compares its cost with the limit of the group", () => {
    const world = worldFor("mia", makers);
    expect(costsOf(world, "group:makers", 10).check.text).toBe(
      "All projects of the group makers: €0 a month now, €10 after. The limit is €10",
    );
    expect(costsOf(world, "group:makers", 11).obstacle).toEqual({
      title: "This is above the limit of the group makers",
      text: "Ask the people who run the platform for a higher limit.",
    });
  });

  it("does not tell its costs to a member from outside the group", () => {
    const world = worldFor("sam", makers);
    expect(costsOf(world, "group:makers", 5).check.text).toBe(
      "It is within the limit of the group makers",
    );
    expect(costsOf(world, "group:makers", 11).obstacle?.text).toBe(
      "The group makers can ask the people who run the platform for a higher limit.",
    );
  });

  it("names the group to who cannot retire it", () => {
    const changes = { ...makers, [workshop]: { ...ofMakers, members: { sam: "change" } } };
    const { question } = prepareAs("sam", "retire", {}, changes);
    expect(question("what")?.refused).toContainEqual(
      expect.objectContaining({
        why: "Only the group makers, which owns workshop, can retire it.",
      }),
    );
  });

  it("is called by its group everywhere", () => {
    const changes = { ...makers, [workshop]: { ...ofMakers, members: { sam: "look" } } };
    const only = { ...changes, [`${shop}/project.yaml`]: { ...ofMakers, owner: "lea" } };
    const seen = prepareAs(
      "sam",
      "component",
      {},
      {
        ...only,
        "projects/blog/project.yaml": undefined,
        "projects/atrium/project.yaml": undefined,
        "projects/atrium/components/atrium.yaml": undefined,
      },
    );
    expect(seen.obstacle?.text).toBe(
      "Ask the group makers, which owns workshop, to let you change it.",
    );
    expect(peopleOf("projects", "group:makers")).toBe("the other projects of the group makers");
  });

  it("says before it is retired that a mistake would keep it from coming back", () => {
    const broken = { ...makers, "groups/makers.yaml": { limit: 3 } };
    const { undo, warnings } = prepareAs("mia", "retire", { what: "project:workshop" }, broken);
    expect(JSON.stringify([undo, warnings])).toContain("groups/makers.yaml has a mistake.");
  });

  it("uses no repository of a project with another owner, and says so", () => {
    const own = { ...ofMakers, owner: "mia", runs: "cloud" };
    const site = { type: "web-app", repository: "a.example/mia/site", runs: "cloud" };
    const { fault } = prepareAs(
      "mia",
      "component",
      { project: "workshop", name: "list", source: "a.example/mia/site" },
      { ...makers, "projects/own/project.yaml": own, "projects/own/components/site.yaml": site },
    );
    expect(fault("source")).toContain("A project with another owner uses this repository.");
  });

  it("comes back only within the limit of the group", () => {
    const changes = {
      ...makers,
      "groups/makers.yaml": limited(1, 10),
      "projects/shed/project.yaml": ofMakers,
      [workshop]: { ...ofMakers, retired },
    };
    const answers = { what: "project:workshop" };
    expect(prepareAs("mia", "bring", answers, changes).obstacle).toEqual({
      title: "The group makers has reached its limit",
      text: "It can have 1, and it has 1. Retire one, or ask the people who run the platform for more.",
    });
  });
});

describe("The limits", () => {
  it("are those of the platform for a person and a group without limits of their own", () => {
    const world = worldFor("mia", { "groups/makers.yaml": {} });
    expect(world.limitsOf("mia")).toEqual({ projects: 5, cost: 25 });
    expect(world.limitsOf("group:makers")).toEqual({ projects: 5, cost: 25 });
  });

  it("of a group are not those of a person with the same name", () => {
    const world = worldFor("mia", { ...makers, "people/makers.yaml": limited(9, 90) });
    expect(world.limitsOf("group:makers")).toEqual({ projects: 2, cost: 10 });
    expect(world.limitsOf("makers")).toEqual({ projects: 9, cost: 90 });
  });

  it("of a group that cannot be read stop only what the group owns", () => {
    const changes = { ...makers, "groups/makers.yaml": { limit: 3 } };
    const world = worldFor("mia", changes);
    expect(costsOf(world, "group:makers", 1).obstacle).toEqual({
      title: "The costs of the group makers cannot be counted",
      text: "groups/makers.yaml has a mistake. Correct it in Git, or ask the people who run the platform.",
    });
    const started = prepareAs("mia", "project", { name: "garden" }, changes);
    expect(started.state).toBe("ready");
    expect(started.question("owner")?.refused?.[0]?.why).toContain("groups/makers.yaml");
  });
});

describe("Start a project", () => {
  const garden = "projects/garden/project.yaml";
  const start = (who: string, answers = {}, changes: Changes = makers) =>
    prepareAs(who, "project", { name: "garden", ...answers }, changes);

  it("asks whose it is, only when a group of the person can own it", () => {
    expect(start("mia").choices("owner")).toEqual(["mia", "group:makers"]);
    expect(start("tom").choices("owner")).toEqual(["tom", "group:makers"]);
    expect(start("lea").question("owner")).toBeUndefined();
    expect(start("mia", {}, {}).question("owner")).toBeUndefined();
  });

  it("is for the person, unless they choose the group", () => {
    expect(start("mia").written).toMatchObject({ [garden]: { owner: "mia" } });
    const { written, row, checks } = start("mia", { owner: "group:makers" });
    expect(written).toMatchObject({ [garden]: { owner: "group:makers" } });
    expect(row("Owner")).toBe("The group makers");
    const only = start("mia", { owner: "group:makers", audience: "me" });
    expect(only.question("audience")?.choices?.[0]?.text).toBe("Only the group");
    expect(only.written).toMatchObject({ [garden]: { runs: "cloud" } });
    expect(start("mia", { audience: "me" }).written).toMatchObject({ [garden]: { runs: "home" } });
    expect(checks?.map(({ text }) => text)).toContain(
      "It is project 2 of the 2 the group makers can have",
    );
  });

  it("does not take a group that the person is not in", () => {
    expect(start("mia", { owner: "group:helpers" }).state).toBe("asking");
  });

  it("still goes for the group when the person has reached their own limit", () => {
    const full = { ...makers, "people/mia.yaml": limited(0, 0) };
    const { state, written, question } = start("mia", {}, full);
    expect(state).toBe("ready");
    expect(written).toMatchObject({ [garden]: { owner: "group:makers" } });
    expect(question("owner")?.refused?.map(({ value }) => value)).toEqual(["mia"]);
    const both = { ...full, "groups/makers.yaml": limited(1, 10) };
    expect(start("mia", {}, both).obstacle?.title).toBe("You have reached your limit");
  });
});

describe("The files", () => {
  const faultOf = (project: object) =>
    readDocuments(documents({ ...makers, [workshop]: { ...ofMakers, ...project } })).faults.find(
      ({ path }) => path === workshop,
    );

  it("ask for the file of a group before it owns a project, and still say whose it is", () => {
    expect(faultOf({ owner: "group:helpers" })).toEqual({
      path: workshop,
      project: "workshop",
      owner: "group:helpers",
      text: "spec.owner is “group:helpers”, and groups/helpers.yaml is missing",
    });
  });

  it.each([
    "group:",
    "Group:makers",
    "groups:makers",
    "group: makers",
    "team:makers",
    "group makers",
    "group/makers",
  ])("do not take “%s” for a person", (name) => {
    const how = `is “${name}”, write the name of a person, or a group as group:makers`;
    expect(faultOf({ owner: name })?.text).toBe(`spec.owner ${how}`);
    expect(faultOf({ members: { [name]: "look" } })?.text).toBe(`a name in spec.members ${how}`);
  });

  it("still know the group when it is written as a field", () => {
    expect(faultOf({ owner: { group: "makers" } })?.owner).toBe("group:makers");
    expect(faultOf({ owner: { Group: " makers" } })?.owner).toBe("group:makers");
    expect(faultOf({ owner: { groups: "makers" } })?.owner).toBe("group:makers");
    expect(faultOf({ owner: { name: "mia" } })?.owner).toBe("mia");
  });

  it.each(["Group:makers", "groups:makers", "group: makers", "  group:makers"])(
    "count a project of “%s” for the group that is meant, and tell its people",
    (owner) => {
      const changes = { ...makers, "groups/makers.yaml": limited(1, 10) };
      const world = worldFor("mia", { ...changes, [workshop]: { ...ofMakers, owner } });
      expect(world.owned("group:makers")).toBe(1);
      expect(world.uncounted("group:makers")).toBe(`${workshop} has a mistake.`);
      expect(world.uncounted("mia")).toBeUndefined();
      expect(world.faults).toHaveLength(1);
      const member = { owner: "lea", members: { [owner]: "change" } };
      expect(worldFor("mia", { [workshop]: { ...ofMakers, ...member } }).faults).toHaveLength(1);
    },
  );

  it.each<[Json]>([
    ["group:"],
    ["team:makers"],
    ["group makers"],
    [{ group: "" }],
    [{ team: "makers" }],
    [{ name: "mia", group: "makers" }],
  ])("do not hide a project from the limits when its owner is unclear: %j", (owner) => {
    expect(worldFor("lea", { [workshop]: { ...ofMakers, owner } }).unowned).toBe(true);
  });

  it.each(["people/kim.yml", "people/team/kim.yaml", "groups/org/makers.yaml"])(
    "name %s, whose limits would not be read",
    (path) => {
      expect(readDocuments(documents({ [path]: limited(1, 1) })).faults).toEqual([
        { path, text: "Atrium does not know this kind of file here" },
      ]);
    },
  );

  it.each([
    ["Kim", "kim", "people/kim.yaml"],
    ["group:Makers", "group:makers", "groups/makers.yaml"],
  ])("count a project of “%s” for %s, whose limits are written", (owner, holder, file) => {
    const world = worldFor("kim", { ...makers, [workshop]: { ...ofMakers, owner } });
    const text = `spec.owner is “${owner}”, and the file with its limits is ${file}`;
    expect(faultOf({ owner })).toMatchObject({ owner: holder, text });
    expect(world.owned(holder)).toBe(1);
    expect(world.uncounted(holder)).toContain("has a mistake");
  });

  it("take a name as it is written when a file has exactly that name", () => {
    const changes = { "people/Kim.yaml": limited(2, 2), [workshop]: { ...ofMakers, owner: "Kim" } };
    expect(readDocuments(documents(changes)).projects.get("workshop")?.owner).toBe("Kim");
  });

  it("do not let a group in a folder own a project", () => {
    const text = "spec.owner is “group:org/makers”, and the name of a group has no / in it";
    const changes = { "groups/org/makers.yaml": {}, [workshop]: ofMakers };
    const { faults } = readDocuments(
      documents({ ...changes, [workshop]: { ...ofMakers, owner: "group:org/makers" } }),
    );
    expect(faults).toContainEqual(expect.objectContaining({ path: workshop, text }));
  });

  it("with a mistake are told to the people of a group that can correct them", () => {
    const paths = (who: string, project: object) =>
      worldFor(who, {
        ...makers,
        [workshop]: { ...ofMakers, runs: "moon", ...project },
      }).faults.map(({ path }) => path);
    expect(paths("mia", {})).toEqual([workshop]);
    expect(paths("mia", { owner: "lea", members: { "group:makers": "change" } })).toEqual([
      workshop,
    ]);
    expect(paths("mia", { owner: "lea", members: { "group:makers": "look" } })).toEqual([]);
  });
});

describe("Who comes in", () => {
  it("is stopped when their file has their name in another case, also when it has a mistake", async () => {
    for (const held of [limited(1, 1), "none"]) {
      const { adapters } = tools({ documents: documents({ "people/Tom.yaml": held }) });
      const garden = { path: "project" as const, answers: { name: "garden" }, ...as("tom") };
      const stopped = {
        title: "people/Tom.yaml has a mistake",
        text: "Ask the people who run the platform to correct it in Git.",
        detail: "people/Tom.yaml: the sign-in writes this name as tom",
      };
      expect(await prepare(adapters, garden)).toMatchObject({ obstacle: stopped });
      expect(await me(adapters, as("tom"))).toMatchObject(stopped);
    }
  });

  it("is said by the sign-in, and nobody needs a file", async () => {
    const { adapters } = tools();
    expect(await me(adapters, as("tom"))).toEqual({
      name: "tom",
      runsPlatform: false,
      groups: ["helpers", "makers"],
      limits: { projects: 5, cost: 25 },
      projects: 0,
      cost: 0,
    });
  });

  it("is not said by a file: who left stays out", async () => {
    const { adapters } = tools({ documents: documents({ "people/noa.yaml": {} }) });
    expect(await me(adapters, as("noa"))).toMatchObject({ title: "noa has no access yet" });
  });

  it("is nobody while the sign-in does not answer", async () => {
    const { adapters } = tools();
    const lost = { ...adapters, "sign-in": { ...adapters["sign-in"], groupsOf: noAnswer } };
    const silent = { title: "The sign-in tool does not answer", silent: true };
    expect(await me(lost, as("sam"))).toMatchObject(silent);
    const answers = { name: "garden" };
    expect(await prepare(lost, { ...as("sam"), path: "project", answers })).toMatchObject({
      state: "blocked",
      obstacle: silent,
    });
  });

  it("is not a person who is called like a group", async () => {
    const { adapters } = tools({ documents: documents(makers) });
    const everyone = { ...adapters["sign-in"], groupsOf: async () => [] };
    expect(await me({ ...adapters, "sign-in": everyone }, as("group:makers"))).toMatchObject({
      title: "group:makers has no access yet",
    });
  });
});

describe("Who runs the platform", () => {
  const changes = { "groups/makers.yaml": { runsPlatform: true } };

  it("can be a group, and its people see the platform", async () => {
    const { adapters } = tools({ documents: documents(changes) });
    expect(await platform(adapters, as("mia"))).toMatchObject({
      signIn: "The sign-in tool",
      groups: [{ name: "makers", runsPlatform: true }],
      people: [
        { name: "kim", limits: { projects: 1, cost: 10 } },
        { name: "lea" },
        { name: "sam", runsPlatform: true },
      ],
    });
    expect(await platform(adapters, as("lea"))).toMatchObject({
      title: "You do not run the platform",
    });
  });

  it("has no limit as a group, and the usual one for projects of their own", () => {
    const world = worldFor("mia", changes);
    expect(world.limitsOf("group:makers")).toBeUndefined();
    expect(world.limitsOf("mia")).toEqual({ projects: 5, cost: 25 });
    expect(costsOf(world, "group:makers", 260).check.text).toBe(
      "All projects of the group makers: €260 a month, was €0",
    );
    expect(costsOf(worldFor("lea", changes), "group:makers", 260).check.text).toBe(
      "The group makers has no limit",
    );
  });
});
