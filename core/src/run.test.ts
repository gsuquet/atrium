import { describe, expect, it } from "vitest";
import type { Document } from "./documents.ts";
import { documents, shop } from "./example.test-support.ts";
import { type Changes, paidShop, retired, versions } from "./example-paths.test-support.ts";
import { noAnswer, tools } from "./example-tools.test-support.ts";
import type { Answers, Confirmed, Confirming, SignIn } from "./ports.ts";
import type { PathId, Preparation } from "./prepare.ts";
import { type Asked, pathsFor, prepare, press } from "./run.ts";

const sam = { name: "sam", agent: false };
const lea = { name: "lea", agent: false };
const now = "2026-12-29T12:00:00Z";
const webApp = { type: "web-app", repository: "a.example/b/old", runs: "cloud", uses: [] };
const garden = { path: "project" as const, answers: { name: "garden" }, now };

const seenIn = (preparation: Preparation) =>
  preparation.state === "ready" ? preparation.seen : "not ready";
const obstacleIn = (preparation: Preparation) =>
  preparation.state === "blocked" ? preparation.obstacle : undefined;
const seenBy = async (who: typeof sam, asked: Omit<Asked, "who"> = garden, from = tools()) =>
  seenIn(await prepare(from.adapters, { ...asked, who }));

describe("the press", () => {
  it("saves one change, made from what was read, in the name of who pressed", async () => {
    const { adapters, saved } = tools();
    const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
    expect(answer).toEqual({ outcome: "saved", run: "1" });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      base: "r1",
      edit: { kind: "write" },
      pressed: { path: "project", by: "sam", at: now, project: "garden" },
    });
    expect(saved[0]?.pressed.answers).toEqual({
      name: "garden",
      audience: "people",
      need: "nothing",
      home: "no",
      place: "cloud",
    });
  });

  it("lets an agent prepare, not press", async () => {
    const { adapters, saved } = tools();
    const agent = { name: "sam", agent: true };
    const seen = await seenBy(agent);
    expect(seen).not.toBe("not ready");
    expect(await press(adapters, { ...garden, who: agent, seen })).toMatchObject({
      outcome: "refused",
      obstacle: { title: "An agent prepares, you press" },
    });
    expect(saved).toEqual([]);
  });

  it("reads the tool itself when the code port shows a copy", async () => {
    const copy = tools();
    const itself = tools();
    const asked: string[] = [];
    copy.adapters.code.toPress = async (person) => {
      asked.push(person);
      return itself.adapters.code;
    };
    const read = itself.adapters.code.read;
    itself.adapters.code.read = async () => ({ ...(await read()), revision: "r2" });
    const seen = await seenBy(sam);
    expect(await press(copy.adapters, { ...garden, who: sam, seen })).toMatchObject({
      outcome: "saved",
    });
    expect(copy.saved).toEqual([]);
    expect(itself.saved).toMatchObject([{ base: "r2" }]);
    expect(asked).toEqual(["sam"]);
  });

  it("asks for nothing fresh for somebody who has no access", async () => {
    const { adapters, saved } = tools();
    let asked = 0;
    adapters["sign-in"].groupsOf = async () => undefined;
    adapters.code.toPress = async () => {
      asked += 1;
      return adapters.code;
    };
    const kim = { name: "kim", agent: false };
    const answer = await press(adapters, { ...garden, who: kim, seen: "" });
    expect(answer).toMatchObject({
      preparation: { obstacle: { title: "kim has no access yet" } },
    });
    expect(asked).toBe(0);
    expect(saved).toEqual([]);
  });

  it("waits when a person pressed too often", async () => {
    const { adapters, saved } = tools();
    adapters.code.toPress = async () => "too-many";
    const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
    expect(answer).toEqual({
      outcome: "refused",
      obstacle: {
        title: "You pressed many times in a short while",
        text: "Nothing changed. Try again in an hour at most.",
      },
    });
    expect(saved).toEqual([]);
  });

  it("changes nothing when it cannot tell how often a person pressed", async () => {
    const { adapters, saved } = tools();
    adapters.code.toPress = noAnswer;
    const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
    expect(answer).toMatchObject({
      outcome: "refused",
      obstacle: { title: "The code tool does not answer", silent: true },
    });
    expect(saved).toEqual([]);
  });

  it("saves nothing that is not ready", async () => {
    const { adapters, saved } = tools();
    const answer = await press(adapters, { ...garden, answers: {}, who: sam, seen: "" });
    expect(answer).toMatchObject({ outcome: "look-again", preparation: { state: "asking" } });
    expect(saved).toEqual([]);
  });

  it("asks to look again when what would happen is not what was shown", async () => {
    const { adapters, saved } = tools();
    const answer = await press(adapters, { ...garden, who: sam, seen: "something else" });
    expect(answer).toMatchObject({ outcome: "look-again", preparation: { state: "ready" } });
    expect(saved).toEqual([]);
  });

  it("tries again by itself when Git moved, but nothing that was shown changed", async () => {
    const { adapters, saved } = tools({ saves: ["moved", { id: "7" }] });
    const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
    expect(answer).toEqual({ outcome: "saved", run: "7" });
    expect(saved).toHaveLength(2);
  });

  it("says when Git refuses Atrium, without blaming who pressed, and does not try again", async () => {
    const { adapters, saved } = tools({ saves: ["refused", { id: "1" }] });
    const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
    expect(answer).toMatchObject({
      outcome: "refused",
      obstacle: {
        title: "Git refused the change",
        text: "Nothing changed. Tell the people who run the platform.",
      },
    });
    expect(saved).toHaveLength(1);
  });

  it("stops trying when Git keeps moving", async () => {
    const { adapters, saved } = tools({ saves: [] });
    const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
    expect(answer).toMatchObject({ outcome: "refused", obstacle: { title: "Git is busy" } });
    expect(saved).toHaveLength(3);
  });

  it("saves nothing that is blocked, even when it was seen", async () => {
    const paid = { owner: "lea", members: {}, privacy: "private", runs: "paid" };
    const from = tools({
      documents: documents({
        "projects/shop/project.yaml": paid,
        "people/lea.yaml": { limits: { projects: 5, cost: 1 } },
      }),
    });
    const answers = { project: "shop", name: "cart", source: "a.example/b/c", place: "paid" };
    const asked = { path: "component" as const, answers, now, who: lea };
    const above = { title: "This is above your limit" };
    const preparation = await prepare(from.adapters, asked);
    expect(preparation).toMatchObject({ obstacle: above, shown: { project: "shop" } });
    for (const seen of ["", "not ready", JSON.stringify(preparation)]) {
      expect(await press(from.adapters, { ...asked, seen })).toMatchObject({
        outcome: "look-again",
        preparation: { obstacle: above },
      });
    }
    expect(from.saved).toEqual([]);
  });

  it("retires only what was named again by hand", async () => {
    const from = tools();
    const asked = { path: "retire" as const, answers: { what: "storefront" }, now, who: lea };
    const seen = await seenBy(lea, asked);
    for (const typed of [undefined, "", "orders"]) {
      expect(
        await press(from.adapters, { ...asked, seen, ...(typed === undefined ? {} : { typed }) }),
      ).toMatchObject({ outcome: "refused", obstacle: { title: "Type the name first" } });
    }
    expect(from.saved).toEqual([]);
    expect(await press(from.adapters, { ...asked, seen, typed: "storefront " })).toEqual({
      outcome: "saved",
      run: "1",
    });
  });

  describe("of a risky change", () => {
    const retiring = { path: "retire" as const, answers: { what: "storefront" }, now, who: lea };
    const typed = "storefront";
    const answering = (...answers: Confirmed[]) => {
      const from = tools({ saves: ["moved", { id: "1" }] });
      const asked: Confirming[] = [];
      const signIn: SignIn = {
        ...from.adapters["sign-in"],
        confirms: async (one) => {
          asked.push(one);
          return (answers.length > 1 ? answers.shift() : answers[0]) ?? "no";
        },
      };
      return { ...from, asked, adapters: { ...from.adapters, "sign-in": signIn } };
    };

    it("asks who presses to confirm it, and saves nothing before", async () => {
      const ask = { challenge: "abc", passkeys: ["one"] };
      const { adapters, asked, saved } = answering({ ask });
      const seen = await seenBy(lea, retiring);
      expect(await press(adapters, { ...retiring, seen, typed })).toEqual({
        outcome: "confirm",
        ask,
      });
      expect(asked).toEqual([{ person: "lea", what: expect.any(String), now }]);
      expect(saved).toEqual([]);
    });

    it("passes the proof on, and saves once it is confirmed, also when Git moved", async () => {
      const { adapters, asked, saved } = answering("yes");
      const seen = await seenBy(lea, retiring);
      const answer = await press(adapters, { ...retiring, seen, typed, proof: "signed" });
      expect(answer).toEqual({ outcome: "saved", run: "1" });
      expect(asked.map(({ proof }) => proof)).toEqual(["signed", "signed"]);
      expect(saved).toHaveLength(2);
    });

    it("saves nothing without a passkey, with a wrong one, or without an answer", async () => {
      const seen = await seenBy(lea, retiring);
      const pressedWith = async (...answers: Confirmed[]) => {
        const { adapters, saved } = answering(...answers);
        const answer = await press(adapters, { ...retiring, seen, typed, proof: "signed" });
        expect(saved).toEqual([]);
        return answer;
      };
      expect(await pressedWith("no-passkey")).toMatchObject({
        outcome: "refused",
        obstacle: { title: "Add a passkey first" },
      });
      expect(await pressedWith("no")).toMatchObject({
        outcome: "refused",
        obstacle: { title: "This was not confirmed" },
      });
      const { adapters, saved } = answering();
      adapters["sign-in"].confirms = noAnswer;
      expect(await press(adapters, { ...retiring, seen, typed })).toMatchObject({
        outcome: "refused",
        obstacle: { title: "The sign-in tool does not answer", silent: true },
      });
      expect(saved).toEqual([]);
    });

    it("is confirmed for this change on this revision only", async () => {
      const whatFor = async (answers: Answers, name: string, revision = "r1") => {
        const { adapters, asked } = answering("no");
        const { read } = adapters.code;
        adapters.code.read = async () => ({ ...(await read()), revision });
        const one = { ...retiring, answers };
        const seen = await seenBy(lea, one);
        await press(adapters, { ...one, seen, typed: name });
        return asked[0]?.what;
      };
      const found = [
        await whatFor({ what: "storefront" }, "storefront"),
        await whatFor({ what: "orders" }, "orders"),
        await whatFor({ what: "storefront" }, "storefront", "r2"),
      ];
      expect(new Set(found).size).toBe(3);
      expect(found).not.toContain(undefined);
    });

    it("asks for no confirmation of any other change", async () => {
      const { adapters, asked } = answering("no");
      const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
      expect(answer).toMatchObject({ outcome: "saved" });
      expect(asked).toEqual([]);
    });
  });

  it("does not fall over an answer that is not one", async () => {
    const from = tools();
    const asked = { path: "retire" as const, now, who: lea };
    for (const answers of [null, undefined, 3, "x", []] as unknown as Asked["answers"][]) {
      expect(await prepare(from.adapters, { ...asked, answers })).toMatchObject({
        state: "asking",
      });
    }
    const answers = { what: "storefront" };
    const seen = await seenBy(lea, { ...asked, answers });
    for (const typed of [5, { toString: 1, valueOf: 1 }, ["storefront"]] as unknown as string[]) {
      expect(await press(from.adapters, { ...asked, answers, seen, typed })).toMatchObject({
        outcome: "refused",
      });
    }
  });

  it("asks to look again when only what would be written is another thing", async () => {
    const file = "projects/shop/components/storefront.yaml";
    const held = (note: string) =>
      tools({
        documents: documents({
          [file]: { type: "web-app", repository: "a.example/b/c", runs: "cloud", note },
        }),
      });
    const asked = { path: "retire" as const, answers: { what: "storefront" }, now, who: lea };
    const seen = await seenBy(lea, asked, held("one"));
    expect(
      await press(held("two").adapters, { ...asked, seen, typed: "storefront" }),
    ).toMatchObject({ outcome: "look-again" });
  });

  it("asks to look again when only something around the fields is another thing", async () => {
    const file = "projects/shop/components/storefront.yaml";
    const held = (label: string) => {
      const files = documents();
      return tools({
        documents: new Map([...files, [file, { ...(files.get(file) as Document), label }]]),
      });
    };
    const asked = { path: "retire" as const, answers: { what: "storefront" }, now, who: lea };
    const seen = await seenBy(lea, asked, held("one"));
    expect(
      await press(held("two").adapters, { ...asked, seen, typed: "storefront" }),
    ).toMatchObject({ outcome: "look-again" });
  });

  it.each(["lea marin", "lea/marin", "lea:marin", "group:makers", ""])(
    "lets nobody in under the name “%s”, which no file could hold",
    async (name) => {
      const { adapters } = tools();
      adapters["sign-in"].groupsOf = async () => [];
      const asked = { ...garden, who: { name, agent: false } };
      expect(obstacleIn(await prepare(adapters, asked))?.title).toContain("has no access yet");
    },
  );

  it("writes in the file of a new project when it started", async () => {
    const { adapters, saved } = tools();
    const seen = await seenBy(sam);
    expect(await press(adapters, { ...garden, who: sam, seen })).toMatchObject({
      outcome: "saved",
    });
    expect(saved[0]).toMatchObject({
      pressed: { at: garden.now },
      edit: {
        documents: {
          "projects/garden/project.yaml": { spec: { owner: "sam", started: garden.now } },
        },
      },
    });
  });

  it("lets in only who has access", async () => {
    const asked = { ...garden, who: { name: "noa", agent: false } };
    const preparation = await prepare(tools().adapters, asked);
    expect(obstacleIn(preparation)?.title).toBe("noa has no access yet");
  });
});

describe("the rights, with a Git that takes everything", () => {
  const onShop: [PathId, Answers, Changes?][] = [
    ["component", { project: "shop", name: "cart", source: "a.example/b/c" }],
    ["resource", { project: "shop", what: "queue", use: ["orders"] }],
    ["endpoint", { what: "orders" }],
    ["live", { what: "storefront", version: "p1" }],
    ["back", { what: "storefront", version: "r2" }],
    ["reach", { what: "shop.example.com", who: "platform" }],
    ["retire", { what: "storefront" }],
    ["retire", { what: "project:shop" }],
    ["bring", { what: "old" }, { [`${shop}/components/old.yaml`]: { ...webApp, retired } }],
  ];
  const open = (changes: Changes = {}) => {
    const from = tools({ documents: documents(changes) });
    const code = { ...from.adapters.code, versions: async () => versions };
    return { ...from, adapters: { ...from.adapters, code } };
  };
  const toType = ({ what = "" }: Answers) => String(what).replace("project:", "");

  it.each(onShop)("lets the owner press %s %j", async (path, answers, changes) => {
    const { adapters, saved } = open(changes);
    const asked = { path, answers, now, who: lea };
    const seen = seenIn(await prepare(adapters, asked));
    const answer = await press(adapters, { ...asked, seen, typed: toType(answers) });
    expect(answer).toMatchObject({ outcome: "saved" });
    expect(saved).toHaveLength(1);
  });

  it.each(onShop)("saves nothing without the right to %s %j", async (path, answers, changes) => {
    const seen = seenIn(await prepare(open(changes).adapters, { path, answers, now, who: lea }));
    for (const name of ["kim", "mia", "noa"]) {
      const { adapters, saved } = open(changes);
      const asked = { path, answers, now, who: { name, agent: false } };
      expect((await prepare(adapters, asked)).state).not.toBe("ready");
      const answer = await press(adapters, { ...asked, seen, typed: toType(answers) });
      expect(answer.outcome).not.toBe("saved");
      expect(saved).toEqual([]);
    }
  });

  it("asks for the groups again at the press, and saves nothing for who left", async () => {
    const { adapters, saved } = open({
      "groups/makers.yaml": {},
      [`${shop}/project.yaml`]: { ...paidShop, owner: "group:makers", members: {} },
    });
    const asked = {
      path: "resource" as const,
      answers: { project: "shop", what: "queue", use: ["orders"] },
      now,
      who: { name: "mia", agent: false },
    };
    const seen = seenIn(await prepare(adapters, asked));
    expect(seen).not.toBe("not ready");
    for (const groupsOf of [async () => [], async () => undefined, noAnswer]) {
      const signIn = { ...adapters["sign-in"], groupsOf };
      const answer = await press({ ...adapters, "sign-in": signIn }, { ...asked, seen });
      expect(answer.outcome).not.toBe("saved");
    }
    expect(saved).toEqual([]);
    expect(await press(adapters, { ...asked, seen })).toMatchObject({ outcome: "saved" });
  });
});

describe("a tool that does not answer", () => {
  it("is named when Git cannot be read", async () => {
    const { adapters } = tools();
    const silent = { ...adapters, code: { ...adapters.code, read: noAnswer } };
    expect(obstacleIn(await prepare(silent, { ...garden, who: sam }))).toEqual({
      title: "The code tool does not answer",
      text: "Nothing changed. Try again in a moment.",
      silent: true,
    });
  });

  it("changes nothing when Git cannot be read at the press, and says so", async () => {
    const { adapters, saved } = tools();
    const silent = { ...adapters, code: { ...adapters.code, read: noAnswer } };
    expect(await press(silent, { ...garden, who: sam, seen: await seenBy(sam) })).toEqual({
      outcome: "refused",
      obstacle: {
        title: "The code tool does not answer",
        text: "Nothing changed. Try again in a moment.",
        silent: true,
      },
    });
    expect(saved).toEqual([]);
  });

  it("does not claim that nothing changed when the answer to a save is lost", async () => {
    const { adapters } = tools();
    const silent = { ...adapters, code: { ...adapters.code, save: noAnswer } };
    expect(await press(silent, { ...garden, who: sam, seen: await seenBy(sam) })).toMatchObject({
      outcome: "unsure",
      obstacle: { text: "It may be saved already. Look in Activity before you try again." },
    });
  });

  it("says that the file of a person has a mistake", async () => {
    const { adapters } = tools({ documents: documents({ "people/sam.yaml": "none" }) });
    expect(obstacleIn(await prepare(adapters, { ...garden, who: sam }))?.title).toBe(
      "people/sam.yaml has a mistake",
    );
  });

  it("is named when the platform file cannot be read", async () => {
    const { adapters } = tools({ documents: documents({ "platform.yaml": undefined }) });
    expect(obstacleIn(await prepare(adapters, { ...garden, who: sam }))).toEqual({
      title: "platform.yaml has a mistake",
      text: "Ask the people who run the platform to correct it in Git.",
      detail: "platform.yaml: it is missing",
    });
  });
});

describe("the versions of components", () => {
  it("are read once, a shared repository too, only for a path that needs them, for what a person can change", async () => {
    const { adapters } = tools();
    const asked: (readonly string[])[] = [];
    const versions = async (repositories: readonly string[]) => {
      asked.push(repositories);
      return new Map();
    };
    const counted = { ...adapters, code: { ...adapters.code, versions } };
    await prepare(counted, { ...garden, who: sam });
    expect(asked).toEqual([]);
    const found = await prepare(counted, { path: "live", answers: {}, who: lea, now });
    expect(asked).toEqual([["code.example.com/lea/orders", "code.example.com/lea/storefront"]]);
    expect(obstacleIn(found)?.title).toBe("Nothing is ready");
  });
});

describe("the list of paths", () => {
  it("says what each one gives, and what is missing before it", async () => {
    const found = await pathsFor(tools().adapters, { who: { name: "kim", agent: false }, now });
    if (!Array.isArray(found)) throw new Error(found.title);
    expect(found.map(({ id }) => id)).toEqual([
      "project",
      "component",
      "resource",
      "endpoint",
      "live",
      "back",
      "reach",
      "retire",
    ]);
    expect(found[0]).toEqual({
      id: "project",
      name: "Start a project",
      gives: "An empty project, ready for its first component",
      group: "Create",
    });
    expect(found[1]?.obstacle?.title).toBe("You can look, not change");
  });

  it("offers to bring back only when something is retired", async () => {
    const blog = { owner: "sam", members: {}, privacy: "private", runs: "cloud" };
    const retired = { since: "2026-12-01", until: "2026-12-31", by: "sam" };
    const { adapters } = tools({
      documents: documents({ "projects/blog/project.yaml": { ...blog, retired } }),
    });
    const found = await pathsFor(adapters, { who: sam, now });
    if (!Array.isArray(found)) throw new Error(found.title);
    expect(found.at(-1)?.id).toBe("bring");
  });

  it("still opens the other paths when the versions cannot be read", async () => {
    const { adapters } = tools();
    const silent = { ...adapters, code: { ...adapters.code, versions: noAnswer } };
    const found = await pathsFor(silent, { who: lea, now });
    if (!Array.isArray(found)) throw new Error(found.title);
    const blocked = found.filter(
      ({ obstacle }) => obstacle?.title === "The code tool does not answer",
    );
    expect(blocked.map(({ id }) => id)).toEqual(["live", "back"]);
  });
});
