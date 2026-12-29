import { describe, expect, it } from "vitest";
import { shop } from "./example.test-support.ts";
import {
  documentOf,
  paidShop,
  prepareAs,
  storefront,
  versions,
} from "./example-paths.test-support.ts";
import { notReady } from "./path-versions.ts";

const belongsTo = { projects: ["shop"], file: "names.yaml" };
const file = `${shop}/components/storefront.yaml`;

describe("Put it live", () => {
  it("merges exactly the preview that was looked at, on what is live now", () => {
    const { press, undo, state, question } = prepareAs("lea", "live");
    expect(state).toBe("ready");
    expect(press?.edit).toEqual({
      kind: "live",
      repository: storefront,
      version: "p1",
      live: "r3",
    });
    expect(question("version")?.choices).toEqual([
      {
        value: "p1",
        text: "gift-cards",
        hint: "What gift-cards brings",
        link: "https://gift-cards.example.com",
      },
    ]);
    expect(undo).toMatchObject({ path: "back", answers: { what: "storefront", version: "r3" } });
  });

  it.each([
    ["p2", "A check failed. Correct it on its branch."],
    ["p3", "Its checks are still running. Try again when they are done."],
    ["p4", "Its preview does not work. Correct it on its branch."],
    ["p5", "It does not fit with what is live now. Bring its branch up to date."],
  ])("refuses %s, and says why", (version, fault) => {
    expect(prepareAs("lea", "live", { version }).fault("version")).toBe(fault);
  });

  it("says so when there is no preview to look at, instead of calling it good", () => {
    const [{ works: _, ...unseen } = expect.fail()] = versions.get(storefront)?.previews ?? [];
    const held = new Map([
      ...versions,
      [storefront, { belongsTo, previews: [unseen], older: [] }] as const,
    ]);
    const { checks, warnings, state } = prepareAs("lea", "live", {}, {}, { held });
    expect(state).toBe("ready");
    expect(checks?.map(({ text }) => text)).not.toContain("Its preview works");
    expect(warnings).toContain("gift-cards has no preview to look at first.");
  });

  it("names what else changes with a shared repository", () => {
    const path = `${shop}/components/orders.yaml`;
    const shared = { [path]: { ...documentOf(path), repository: `https://${storefront}.git` } };
    const warning = "orders comes from the same repository, and changes too.";
    for (const id of ["live", "back"] as const) {
      expect(prepareAs("lea", id, { what: "storefront" }, shared).warnings).toEqual([warning]);
    }
  });

  it("does not touch a repository that a project of somebody else uses too", () => {
    const mirror = { type: "web-app", repository: storefront, runs: "cloud" };
    const changes = {
      [`${shop}/project.yaml`]: { ...paidShop, members: {} },
      "projects/blog/components/mirror.yaml": mirror,
    };
    for (const id of ["live", "back"] as const) {
      expect(prepareAs("sam", id, { what: "mirror" }, changes).press).toBeUndefined();
      expect(prepareAs("lea", id, {}, changes).press).toBeUndefined();
    }
  });

  it("does not touch a shared repository when the other file has a mistake, or name what is retired", () => {
    const mirror = (more: object) => ({
      [`${shop}/project.yaml`]: { ...paidShop, members: {} },
      "projects/blog/components/mirror.yaml": { repository: storefront, ...more },
    });
    expect(prepareAs("lea", "live", {}, mirror({ type: "robot" })).press).toBeUndefined();
    const gone = {
      type: "web-app",
      runs: "cloud",
      retired: { since: "2026-12-01", until: "2026-12-31", by: "sam" },
    };
    const { state, warnings } = prepareAs("lea", "live", {}, mirror(gone));
    expect([state, warnings]).toEqual(["ready", []]);
  });

  it("leaves a repository to Git when a person may only look at another project of it", () => {
    const changes = {
      "projects/blog/project.yaml": {
        ...documentOf("projects/blog/project.yaml"),
        members: { lea: "look" },
      },
      "projects/blog/components/mirror.yaml": {
        type: "web-app",
        repository: storefront,
        runs: "cloud",
      },
    };
    expect(prepareAs("lea", "live", {}, changes).press).toBeUndefined();
  });

  it("tells the others of a project no name of another one that shares its repository", () => {
    const hidden = { type: "web-app", repository: storefront, runs: "cloud" };
    const changes = {
      "projects/garden/project.yaml": { ...paidShop, members: {}, runs: "cloud" },
      "projects/garden/components/hidden.yaml": hidden,
      [`${shop}/components/admin.yaml`]: hidden,
    };
    const { press, warnings } = prepareAs("lea", "live", { what: "storefront" }, changes);
    expect(press?.pressed.things).toEqual(["live:admin", "live:storefront"]);
    expect(JSON.stringify(press)).not.toContain("hidden");
    expect(warnings).toEqual(["hidden and admin come from the same repository, and change too."]);
    for (const path of ["live", "back"] as const) {
      const { obstacle } = prepareAs("sam", path, {}, changes);
      expect(obstacle?.text).toContain(
        "A project of somebody else uses the repository of storefront",
      );
    }
  });

  it("asks to correct a file rather than blame somebody else for it", () => {
    const changes = {
      "projects/garden/project.yaml": { owner: "lea", privacy: "none" },
      "projects/garden/components/site.yaml": {
        type: "web-app",
        repository: storefront,
        runs: "cloud",
      },
    };
    for (const who of ["lea", "sam"]) {
      expect(prepareAs(who, "live", {}, changes).obstacle?.text).toContain(
        "A project with a mistake in its file uses the repository of storefront too.",
      );
    }
  });

  it("says before the press that going back leaves the data", () => {
    const using = { [file]: { ...documentOf(file), uses: ["shop-db"] } };
    expect(prepareAs("lea", "live", {}, using).warnings).toEqual([
      "Going back later does not undo changes to data.",
    ]);
  });

  it("cannot go back from a first version", () => {
    const found = versions.get(storefront);
    const held = new Map([[storefront, { belongsTo, previews: found?.previews ?? [], older: [] }]]);
    const { undo, press } = prepareAs("lea", "live", {}, {}, { held });
    expect(undo).toEqual({ never: "Nothing was live before." });
    expect(press?.edit).not.toHaveProperty("live");
  });

  it("moves nothing in a repository that does not name the project", () => {
    const found = versions.get(storefront);
    if (!found) throw new Error("No versions");
    const held = new Map([
      [storefront, { ...found, belongsTo: { projects: ["blog"], file: "names.yaml" } }],
    ]);
    const text =
      "The repository of storefront does not name shop as its project. Add shop to names.yaml there first.";
    for (const path of ["live", "back"] as const) {
      const { press, obstacle } = prepareAs("lea", path, { what: "storefront" }, {}, { held });
      expect(press).toBeUndefined();
      expect(obstacle?.text).toContain(text);
      expect(JSON.stringify(obstacle)).not.toContain("gift-cards");
    }
  });

  it("moves nothing in a repository that Atrium cannot open", () => {
    const { obstacle } = prepareAs("lea", "live", {}, {}, { held: new Map() });
    expect(obstacle?.text).toContain("Atrium has no access to the repository of storefront.");
  });

  it("says what each preview waits for when nothing is ready", () => {
    const found = versions.get(storefront);
    const previews = (found?.previews ?? []).filter(({ id }) => id === "p2");
    const held = new Map([...versions, [storefront, { belongsTo, previews, older: [] }]]);
    expect(prepareAs("lea", "live", {}, {}, { held }).obstacle).toEqual({
      title: "Nothing is ready",
      text: "dark-menu, of storefront: A check failed. Correct it on its branch.",
    });
    const none = new Map(
      [storefront, "code.example.com/lea/orders"].map((one) => [
        one,
        { belongsTo, previews: [], older: [] },
      ]),
    );
    expect(prepareAs("lea", "live", {}, {}, { held: none }).obstacle?.text).toBe(
      "No preview is waiting to go live. Propose a change from a branch, and it gets its own preview.",
    );
  });

  it("is only for a component from a repository, where there are previews", () => {
    const image = { type: "web-app", image: "a.example/b:1", runs: "cloud", uses: [] };
    expect(
      prepareAs(
        "lea",
        "live",
        { what: "orders" },
        { [`${shop}/components/orders.yaml`]: image },
      ).fault("what"),
    ).toBe("orders has no previews, so Atrium cannot change its versions yet.");
    const none = {
      [file]: { ...documentOf(file), runs: "paid" },
      [`${shop}/components/orders.yaml`]: image,
    };
    expect(prepareAs("lea", "live", {}, none).obstacle?.title).toBe(
      "Atrium cannot do this here yet",
    );
    expect(
      prepareAs(
        "lea",
        "back",
        {},
        {
          [file]: undefined,
          [`${shop}/components/orders.yaml`]: undefined,
          [`${shop}/endpoints/shop.example.com.yaml`]: undefined,
        },
      ).obstacle?.title,
    ).toBe("First, add a component");
  });

  it("shows nothing of a project that a person can no longer change", () => {
    const alone = { [`${shop}/project.yaml`]: { ...paidShop, members: {} } };
    expect(prepareAs("sam", "live", {}, alone).obstacle?.title).toBe("Nothing is ready");
  });
});

describe("Go back a version", () => {
  it("goes back to the version before, or to an older one", () => {
    expect(prepareAs("lea", "back").press?.edit).toEqual({
      kind: "back",
      repository: storefront,
      version: "r2",
      live: "r3",
    });
    expect(prepareAs("lea", "back", { version: "r1" }).shown?.summary).toBe(
      "Take storefront back to faster-images",
    );
  });

  it("says that data does not go back with it", () => {
    const using = { [file]: { ...documentOf(file), uses: ["shop-db"] } };
    expect(prepareAs("lea", "back", {}, using).warnings).toHaveLength(1);
    expect(prepareAs("lea", "back").warnings).toEqual([]);
  });

  it("needs a version that is live now", () => {
    const older = versions.get(storefront)?.older ?? [];
    const held = new Map([[storefront, { belongsTo, previews: [], older }]]);
    expect(prepareAs("lea", "back", {}, {}, { held }).obstacle?.title).toBe(
      "There is no older version yet",
    );
  });

  it("says that there is no older version yet, or no project", () => {
    const live = versions.get(storefront)?.live;
    const held = new Map([
      [storefront, { belongsTo, previews: [], older: [], ...(live ? { live } : {}) }],
    ]);
    expect(prepareAs("lea", "back", {}, {}, { held }).obstacle?.title).toBe(
      "There is no older version yet",
    );
    expect(prepareAs("kim", "back").obstacle?.title).toBe("You can look, not change");
  });

  it("refuses a component that had one version only", () => {
    expect(prepareAs("lea", "back", { what: "orders" }).fault("what")).toBe(
      "orders has no older version to go back to.",
    );
  });
});

describe("a preview", () => {
  const good = { id: "c4", name: "photos", note: "", checks: "passed", fits: true } as const;

  it("is not ready while its repository asks for more than checks", () => {
    expect(notReady(good)).toBeUndefined();
    expect(notReady({ ...good, asksMore: true })).toMatch("asks for more than checks");
  });
});
