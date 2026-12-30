import { type Database, keptDeliveryInD1, keptInD1 } from "@atrium/adapters/indexed";
import { openPretend } from "@atrium/adapters/pretend";
import { type MergedChange, type Progress, versionOf } from "@atrium/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  audience,
  exampleAccess,
  team,
} from "../../adapters/src/cloudflare-access/example-access.test-support.ts";
import {
  account,
  exampleCloudflare,
  token,
} from "../../adapters/src/cloudflare-workers/example-cloudflare.test-support.ts";
import { exampleDatabase } from "../../adapters/src/indexed/example-database.test-support.ts";
import limits from "../../limits.json" with { type: "json" };
import { createAtrium, createRefresh, type Setting } from "../src/atrium.ts";
import {
  answers,
  appSettings,
  exampleGitHub,
  file,
  files,
  people,
  repository,
  send,
} from "./example-atrium.test-support.ts";

const projects = 10;
const componentsOfEach = 4;
const runs = 31;
const pretend = openPretend();

for (let project = 0; project < projects; project += 1) {
  const folder = `projects/project-${project}`;
  files[`${folder}/project.yaml`] = file(
    "Project",
    `project-${project}`,
    "owner: sam\n  members: { lea: change }\n  privacy: public\n  runs: cloudflare",
  );
  for (let component = 0; component < componentsOfEach; component += 1) {
    const name = `web-${project}-${component}`;
    files[`${folder}/components/${name}.yaml`] = file(
      "Component",
      name,
      `type: web-app\n  repository: github.com/sam/web-${project}\n  runs: cloudflare\n  uses: []`,
    );
  }
}

const another = { ...answers, name: "meadow" };
const endpoint = { what: "web-0-0", name: "web.example.com", who: "sign-in" };
const component = { what: "web-0-0" };
const pullRequestsOfOthers = 300;
const changesOf = { "a GitHub key": 100, "its own key": 300 };

const access = await exampleAccess(Date.now);
const pass = await access.sign({ email: "sam@example.com" });
const { app, settings } = await appSettings();
const noPasskeys = {
  of: async () => [],
  add: async () => false,
};

const buildsOfEach = 100;
const cloudflare = exampleCloudflare();
for (let project = 0; project < projects; project += 1) {
  for (let component = 0; component < componentsOfEach; component += 1) {
    const name = `web-${project}-${component}`;
    cloudflare.add(name);
    for (let made = 0; made < buildsOfEach; made += 1) {
      cloudflare.build(name, String(made).padStart(40, "0"), "success");
    }
  }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const aloneWith = (fetch: Fetch, index: Database): Setting => ({
  pretend,
  repository,
  fetch: (url, init) => {
    if (url.startsWith(team)) return access.fetch(url);
    const isCloudflare = url.startsWith("https://api.cloudflare.com/");
    return isCloudflare ? cloudflare.fetch(url, init) : fetch(url, init);
  },
  alone: {
    app: settings,
    access: { team, audience, people: { "sam@example.com": "sam" } },
    passkeys: noPasskeys,
    index,
    cloudflare: { account, token },
    memory: { keys: new Map(), certificates: new Map() },
  },
});

const waysIn = {
  "a GitHub key": (fetch: Fetch) => createAtrium({ pretend, repository, fetch }, () => {}),
  "its own key": (fetch: Fetch, index: Database) => createAtrium(aloneWith(fetch, index), () => {}),
};

const landedInEach = 20;
const openInEach = 10;

function siteOf(project: number, author: string) {
  const name = `web-${project}`;
  const site = exampleGitHub({
    address: `sam/${name}`,
    checks: ["types"],
    files: { ".github/atrium.yaml": file("Repository", name, `projects: [project-${project}]`) },
  });
  for (let made = 1; made <= landedInEach + openInEach; made += 1) {
    const branch = `page-${made}`;
    site.branch(branch);
    site.push({ [`${branch}.html`]: branch }, `feat: add ${branch}`, branch);
    const { number } = site.propose({ branch, title: `feat: add ${branch}`, author });
    if (made <= landedInEach) site.mergeByHand(number);
  }
  site.updateBranch(String(landedInEach + openInEach));
  site.finishChecks(String(landedInEach + openInEach));
  return site;
}

type WayIn = keyof typeof waysIn;

function sendBy(wayIn: WayIn, address: string, body?: object) {
  if (wayIn === "a GitHub key") return send(address, body);
  const request = send(address, body, "");
  request.headers.set("Cf-Access-Jwt-Assertion", pass);
  return request;
}

async function busyGitHub(wayIn: WayIn) {
  const isAlone = wayIn === "its own key";
  const sites = Array.from({ length: projects }, (_, project) => siteOf(project, "lea"));
  const github = exampleGitHub({
    files,
    people,
    app,
    checks: isAlone ? ["files"] : [],
    beside: sites,
  });
  const author = isAlone ? "atrium[bot]" : "sam";
  github.wait(Date.now() - github.time());
  const index = exampleDatabase().kept;
  const atrium = waysIn[wayIn](github.fetch, index);
  const prepared = await atrium(sendBy(wayIn, "paths/project/prepare", { answers }));
  const { seen } = (await prepared.json()) as { seen: string };
  await atrium(sendBy(wayIn, "paths/project/press", { answers, seen }));
  if (isAlone) github.finishChecks("1");
  const proposeByHand = (count: number) => {
    github.branch("by-hand");
    for (let made = 0; made < count; made += 1) {
      github.propose({ branch: "by-hand", body: "A long story. ".repeat(500) });
    }
  };
  const [first] = github.pulls;
  const record = github.head()?.message ?? "";
  for (let made = 1; made < changesOf[wayIn]; made += 1) {
    github.branch(`atrium/${made}`);
    github.push({}, record, `atrium/${made}`);
    const { state = "OPEN", mergedAt, mergeCommit } = first ?? {};
    const ended = mergedAt && mergeCommit ? { mergedAt, mergeCommit } : {};
    Object.assign(github.propose({ branch: `atrium/${made}`, author }), { state, ...ended });
  }
  proposeByHand(isAlone ? 1 : pullRequestsOfOthers);
  if (isAlone) await createRefresh(aloneWith(github.fetch, index), () => {})("timer");
  return { github, index };
}

function recording<Asked extends unknown[]>(answers: string[], ask: (...asked: Asked) => unknown) {
  return async (...asked: Asked) => {
    const answer = await ask(...asked);
    answers.push(JSON.stringify(answer));
    return answer as never;
  };
}

const askedIn = (url: string, { body }: RequestInit) =>
  `${url} ${String(body).split('","variables":', 1)}`;

function replaying(answers: readonly string[]) {
  let next = 0;
  return () => {
    next += 1;
    return answers[(next - 1) % answers.length] ?? "";
  };
}

function recordedBy({ github, index }: Awaited<ReturnType<typeof busyGitHub>>) {
  const answersOfGitHub: string[] = [];
  const answersOfIndex: string[] = [];
  const questionsToGitHub: string[] = [];
  const fetch: Fetch = async (url, init) => {
    const answer = await github.fetch(url, init);
    questionsToGitHub.push(askedIn(url, init));
    answersOfGitHub.push(await answer.clone().text());
    return answer;
  };
  const database: Database = { ...index, batch: recording(answersOfIndex, index.batch) };
  const forget = () => {
    answersOfGitHub.length = 0;
    questionsToGitHub.length = 0;
    answersOfIndex.length = 0;
  };
  const replayed = (): [Fetch, Database] => {
    const gitHub = new Map<string, () => string>();
    for (const question of new Set(questionsToGitHub)) {
      const isIt = (_: string, index: number) => questionsToGitHub[index] === question;
      gitHub.set(question, replaying(answersOfGitHub.filter(isIt)));
    }
    const kept = replaying(answersOfIndex);
    return [
      async (url, init) => new Response(gitHub.get(askedIn(url, init))?.()),
      { ...index, batch: async () => JSON.parse(kept()) },
    ];
  };
  return { fetch, database, forget, replayed, calls: () => answersOfGitHub.length };
}

async function middleTimeOf(prepare: () => Promise<() => Promise<void>>): Promise<number> {
  const times: number[] = [];
  for (let run = 0; run < runs; run += 1) {
    const work = await prepare();
    const start = process.cpuUsage();
    await work();
    const { user, system } = process.cpuUsage(start);
    times.push((user + system) / 1000);
  }
  times.sort((one, other) => one - other);
  return times[(runs - 1) / 2] ?? Number.POSITIVE_INFINITY;
}

interface Prepared {
  seen: string;
  questions: { key: string; value?: string }[];
}

async function measured(
  wayIn: WayIn,
  address: string,
  asked?: Record<string, string>,
  busy = busyGitHub(wayIn),
) {
  const { fetch, database, forget, replayed, calls } = recordedBy(await busy);
  const atrium = () => waysIn[wayIn](fetch, database);
  const body = asked && { answers: asked, seen: "" };
  if (body && address.endsWith("press")) {
    const prepared = await atrium()(sendBy(wayIn, address.replace("press", "prepare"), body));
    const { seen, questions } = (await prepared.json()) as Prepared;
    const all = Object.fromEntries(questions.map(({ key, value }) => [key, value ?? ""]));
    Object.assign(body, { seen, answers: { ...all, ...asked } });
  }
  forget();
  const first = await atrium()(sendBy(wayIn, address, body));
  expect(first.status).toBe(200);
  if (address.endsWith("press")) expect(await first.json()).toMatchObject({ outcome: "saved" });

  const milliseconds = await middleTimeOf(async () => {
    const again = waysIn[wayIn](...replayed());
    const request = sendBy(wayIn, address, body);
    return async () => expect((await again(request)).status).toBe(200);
  });
  return { calls: calls(), milliseconds };
}

const everyWay: [string, Record<string, string>?][] = [
  ["status"],
  ["me"],
  ["projects"],
  ["platform"],
  ["paths"],
  ["changes"],
  ["changes/1"],
  ["notices"],
  ["paths/project/prepare", another],
  ["paths/project/press", another],
  ["paths/endpoint/prepare", endpoint],
  ["paths/endpoint/press", endpoint],
];
const withItsKey: typeof everyWay = [
  ["paths/live/prepare", component],
  ["paths/live/press", component],
  ["paths/back/prepare", component],
  ["paths/back/press", component],
];

afterEach(() => vi.restoreAllMocks());

describe.each([
  ["a GitHub key", everyWay],
  ["its own key", [...everyWay, ...withItsKey]],
] as const)("With %s", (wayIn, routes) => {
  it.each(routes)("%s stays under the limits", async (...route) => {
    const { calls, milliseconds } = await measured(wayIn, ...route);
    console.log(`${wayIn}, ${route[0]}: ${calls} calls to GitHub, ${milliseconds.toFixed(1)} ms`);
    const isPage = wayIn === "its own key" && !route[0].endsWith("press");
    expect(calls).toBeLessThanOrEqual(isPage ? 0 : limits.routeCallsToGitHub);
    expect(milliseconds).toBeLessThanOrEqual(limits.routeProcessorMilliseconds);
  });
});

const putLive = 100;

function putLiveAt(at: string, made: number): MergedChange {
  const project = `project-${made % projects}`;
  const what = `web-${made % projects}-${made % componentsOfEach}`;
  const version = String(made);
  return {
    ...{ id: `sam.web-${made % projects}.${1000 + made}`, state: "merged", at, revision: version },
    repository: `github.com/sam/web-${made % projects}`,
    pressed: {
      ...{ path: "live", answers: { what, version }, project, things: [versionOf(what)] },
      ...{ summary: `Put page-${made} live on ${what}`, by: "sam", at, steps: ["Built", "Runs"] },
      ...{ done: { title: `page-${made} is live`, rows: [] }, stays: "It went on running" },
      undo: { text: "Go back", path: "back", answers: { what, version: String(made - 1) } },
    },
  };
}

async function manyVersions() {
  const busy = await busyGitHub("its own key");
  const now = Date.now();
  const changes = Array.from({ length: putLive }, (_, made) =>
    putLiveAt(new Date(now + made).toISOString(), made),
  );
  await keptInD1(busy.index, repository).keep({
    ...{ askedAt: now, isWhole: true, works: true, isMoving: false, gone: [] },
    changes: changes.map((change) => ({ change, isOpen: false })),
  });
  const told = changes.map(({ id, at }) => {
    const progress: Progress = { state: "works", at };
    return [id, { progress, toldAt: now }] as const;
  });
  const works = { askedAt: now, works: true };
  await keptDeliveryInD1(busy.index, repository).keep({ told: new Map(told), ...works });
  return busy;
}

describe("After many versions went live", () => {
  it.each(["projects", "paths", "changes", "notices"])(
    "%s stays under the limits",
    async (address) => {
      const { milliseconds } = await measured("its own key", address, undefined, manyVersions());
      console.log(`After many versions, ${address}: ${milliseconds.toFixed(1)} ms`);
      expect(milliseconds).toBeLessThanOrEqual(limits.routeProcessorMilliseconds);
    },
  );
});

describe("A page with the refresh behind it", () => {
  it.each(["projects", "paths", "changes"])("%s stays under the limits", async (address) => {
    const { fetch, database, forget, replayed } = recordedBy(await busyGitHub("its own key"));
    const now = Date.now() + 11_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const open = async (...tools: [Fetch, Database]) => {
      const setting = aloneWith(...tools);
      const { status } = await createAtrium(setting, () => {})(sendBy("its own key", address));
      expect(status).toBe(200);
      await createRefresh(setting, () => {})("page");
    };
    forget();
    await open(fetch, database);
    const milliseconds = await middleTimeOf(async () => {
      const tools = replayed();
      return () => open(...tools);
    });
    console.log(`${address}, with the refresh behind it: ${milliseconds.toFixed(1)} ms`);
    expect(milliseconds).toBeLessThanOrEqual(limits.routeProcessorMilliseconds);
  });
});

describe("The timer", () => {
  it.each([
    ["when nothing changed", {}],
    ["when Git changed", { "people/kim.yaml": file("Person", "kim", "runsPlatform: false") }],
  ])("stays under the limits %s", async (when, added) => {
    const busy = await busyGitHub("its own key");
    if (Object.keys(added).length > 0) busy.github.push(added);
    const { fetch, database, replayed, calls } = recordedBy(busy);
    const lines: string[] = [];
    const log = (line: string) => void lines.push(line);
    await createRefresh(aloneWith(fetch, database), log)("timer");
    const milliseconds = await middleTimeOf(async () => {
      const refresh = createRefresh(aloneWith(...replayed()), log);
      return () => refresh("timer");
    });
    console.log(`The timer, ${when}: ${calls()} calls to GitHub, ${milliseconds.toFixed(1)} ms`);
    expect(lines.join()).not.toContain("fault");
    expect(calls()).toBeLessThanOrEqual(limits.timerCallsToGitHub);
    expect(milliseconds).toBeLessThanOrEqual(limits.timerProcessorMilliseconds);
  });

  it("closes what stopped under the limits", async () => {
    const { github } = await busyGitHub("its own key");
    const busy = { github, index: exampleDatabase().kept };
    for (const pull of github.pulls.slice(-21, -1)) pull.state = "OPEN";
    await createRefresh(aloneWith(github.fetch, busy.index), () => {})("timer");
    const now = Date.now() + 300_000;
    github.wait(300_000);
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const { fetch, database, replayed, calls } = recordedBy(busy);
    await createRefresh(aloneWith(fetch, database), () => {})("timer");
    const milliseconds = await middleTimeOf(async () => {
      const refresh = createRefresh(aloneWith(...replayed()), () => {});
      return () => refresh("timer");
    });
    console.log(`The timer that closes: ${calls()} calls to GitHub, ${milliseconds.toFixed(1)} ms`);
    expect(github.pulls.filter(({ state }) => state === "OPEN")).toHaveLength(1 + 15);
    expect(calls()).toBeLessThanOrEqual(limits.closingTimerCallsToGitHub);
    expect(milliseconds).toBeLessThanOrEqual(limits.timerProcessorMilliseconds);
  });

  it("fills an empty index under the limits", async () => {
    const { github } = await busyGitHub("its own key");
    const busy = { github, index: exampleDatabase().kept };
    const { fetch, database, replayed, calls } = recordedBy(busy);
    await createRefresh(aloneWith(fetch, database), () => {})("timer");
    const milliseconds = await middleTimeOf(async () => {
      const refresh = createRefresh(aloneWith(...replayed()), () => {});
      return () => refresh("timer");
    });
    console.log(`The first time: ${calls()} calls to GitHub, ${milliseconds.toFixed(1)} ms`);
    expect(calls()).toBeLessThanOrEqual(limits.firstTimerCallsToGitHub);
    expect(milliseconds).toBeLessThanOrEqual(limits.timerProcessorMilliseconds);
  });
});
