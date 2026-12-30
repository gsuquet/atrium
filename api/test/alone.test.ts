import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { exampleAuthenticator } from "../../adapters/src/passkeys/example-authenticator.test-support.ts";
import {
  answers,
  appSettings,
  exampleGitHub,
  file,
  files,
  repository,
  send,
} from "./example-atrium.test-support.ts";

const origin = "https://atrium.example";
const database = env.PASSKEYS;
const garden = "projects/garden/project.yaml";

interface Found {
  outcome?: string;
  run?: string;
  seen?: string;
  challenge?: string;
  ask?: { challenge: string };
  passkeys?: object[];
  questions?: { key: string; choices: { value: string }[] }[];
}

beforeEach(async () => {
  await database.batch([database.prepare("DROP TABLE IF EXISTS passkeys")]);
  const tables = [
    "files_1",
    "changes_1",
    "lists_1",
    "versions_2",
    "state_2",
    "presses_1",
    "delivery_1",
  ];
  await env.INDEX.batch(tables.map((name) => env.INDEX.prepare(`DROP TABLE IF EXISTS ${name}`)));
});
afterEach(() => vi.unstubAllGlobals());

const nameOf = (project: string) =>
  file("Repository", "site", `projects: [${project}]`).replace("\n\n", "\n");

function siteOfGarden() {
  const site = exampleGitHub({
    address: "lea/site",
    checks: ["types"],
    files: { ".github/atrium.yaml": nameOf("garden"), "index.html": "start" },
  });
  for (const branch of ["hello", "photos"]) {
    site.branch(branch);
    site.push({ [`${branch}.html`]: branch }, `feat: add ${branch}`, branch);
    const { number } = site.propose({ branch, title: `feat: add ${branch}` });
    site.finishChecks(String(number));
    if (branch === "hello") site.mergeByHand(number);
  }
  return site;
}

async function start(rules: { lacks?: string } = {}) {
  vi.resetModules();
  const worker = (await import("../src/worker.ts")).default;
  const { app, settings } = await appSettings();
  const site = siteOfGarden();
  const github = exampleGitHub({
    files,
    app: { ...app, ...rules },
    checks: ["files"],
    beside: [site],
  });
  for (const place of [github, site]) place.wait(Date.now() - place.time());
  const access = await exampleAccess(Date.now);
  const cloudflare = exampleCloudflare(new Date().toISOString());
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    if (url.startsWith(team)) return access.fetch(url);
    const isCloudflare = url.startsWith("https://api.cloudflare.com/");
    return (isCloudflare ? cloudflare : github).fetch(url, init);
  });
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line) => void lines.push(String(line)));
  const all = {
    GITHUB_REPOSITORY: repository,
    GITHUB_APP_ID: settings.id,
    GITHUB_APP_INSTALLATION: settings.installation,
    GITHUB_APP_PRIVATE_KEY: settings.privateKey,
    TEAM_DOMAIN: team,
    POLICY_AUD: audience,
    PEOPLE: JSON.stringify({ "sam@example.com": "sam", "lea@example.com": "lea" }),
    PASSKEYS: database,
    INDEX: env.INDEX,
    CLOUDFLARE_ACCOUNT_ID: account,
    CLOUDFLARE_READ_TOKEN: token,
  };
  const timer = () => worker.scheduled({}, all as never);
  const later: Promise<void>[] = [];
  const context = { waitUntil: (work: Promise<void>) => void later.push(work) };
  const as = async (email: string) => access.sign({ email });
  const askWith = (
    pass: string | undefined,
    address: string,
    body?: object,
    setting: typeof all & { VERSION?: { id: string } } = all,
  ) => {
    const request = send(address, body, "");
    if (pass) request.headers.set("Cf-Access-Jwt-Assertion", pass);
    return worker.fetch(request, setting as never, context);
  };
  const askAs = async (who: string, address: string, body?: object) =>
    askWith(await as(`${who}@example.com`), address, body);
  const jsonAs = async (who: string, address: string, body?: object) =>
    (await askAs(who, address, body)).json() as Promise<Found>;
  const walk = async (who: string, path: string, given: object, more: object = {}) => {
    const { seen } = await jsonAs(who, `paths/${path}/prepare`, { answers: given });
    const found = await jsonAs(who, `paths/${path}/press`, { answers: given, seen, ...more });
    if (found.run) {
      const [number, , inSite] = found.run.split(".");
      if (inSite && site.pulls[Number(inSite) - 1]?.state === "OPEN") site.finishChecks(inSite);
      if (!inSite) github.finishChecks(number ?? "");
      await timer();
    }
    return found;
  };
  const addPasskey = async (who: string, id: string) => {
    const phone = await exampleAuthenticator(origin, { id });
    const { challenge = "" } = await jsonAs(who, "passkeys/ask", {});
    const added = await jsonAs(who, "passkeys", { made: await phone.make(challenge) });
    return { phone, added };
  };
  return {
    ...{ github, site, access, lines, all, askWith, askAs, jsonAs, as, walk, addPasskey },
    ...{ timer, later, cloudflare },
  };
}

describe("Whether a change is live", () => {
  const stateOf = async ({ jsonAs }: Awaited<ReturnType<typeof start>>) =>
    ((await jsonAs("lea", "changes/1")) as { state?: string }).state;

  it("follows the job that applies the files, and says when it is done", async () => {
    const atrium = await start();
    await atrium.walk("lea", "project", answers);
    expect(await atrium.jsonAs("lea", "changes/1")).toMatchObject({
      state: "running",
      noReport: true,
    });
    atrium.github.runJob("cloudflare", "SUCCESS");
    await atrium.timer();
    expect(await stateOf(atrium)).toBe("done");
  });

  it("says that it failed, and that Cloudflare works", async () => {
    const atrium = await start();
    await atrium.walk("lea", "project", answers);
    atrium.github.runJob("cloudflare", "FAILURE");
    await atrium.timer();
    expect(await atrium.jsonAs("lea", "changes/1")).toMatchObject({
      state: "stopped",
      stopped: { by: "delivery", why: "Not everything that Git asks for is on Cloudflare" },
    });
    expect(await atrium.jsonAs("lea", "status")).toMatchObject({
      ports: expect.arrayContaining([{ port: "delivery", tool: "Cloudflare", works: true }]),
    });
  });

  it("does without a key for Cloudflare, and says that it does not work", async () => {
    const atrium = await start();
    atrium.all.CLOUDFLARE_READ_TOKEN = "";
    await atrium.walk("lea", "project", answers);
    atrium.github.runJob("cloudflare", "SUCCESS");
    await atrium.timer();
    expect(await stateOf(atrium)).toBe("done");
    expect(atrium.cloudflare.asked).toEqual([]);
    expect(await atrium.jsonAs("lea", "status")).toMatchObject({
      ports: expect.arrayContaining([{ port: "delivery", tool: "Cloudflare", works: false }]),
    });
  });

  it("follows a new change behind the page, without the timer", async () => {
    const atrium = await start();
    await atrium.walk("lea", "project", answers);
    await env.INDEX.batch([env.INDEX.prepare("DROP TABLE delivery_1")]);
    atrium.github.runJob("cloudflare", "SUCCESS");
    expect(await stateOf(atrium)).toBe("running");
    await Promise.all(atrium.later);
    expect(await stateOf(atrium)).toBe("done");
  });

  it("still asks Cloudflare when GitHub is away", async () => {
    const atrium = await start();
    atrium.github.goAway();
    await atrium.timer();
    expect(atrium.cloudflare.asked).toEqual(["workers/scripts"]);
  });

  it("never tells the key of Cloudflare in the log", async () => {
    const atrium = await start();
    await atrium.walk("lea", "project", answers);
    atrium.cloudflare.breakAt("workers");
    await atrium.timer();
    expect(atrium.lines.join()).toContain("Cloudflare answered 500");
    expect(atrium.lines.join()).not.toContain(token);
  });
});

describe("Atrium with its own key", () => {
  it("makes the change of a person without a GitHub account, and says who pressed", async () => {
    const { github, walk, lines, all } = await start();
    expect(await walk("lea", "project", answers)).toEqual({ outcome: "saved", run: "1" });
    expect(github.file(garden)).toContain("owner: lea");
    expect(github.head()?.message).toContain('"by":"lea"');
    const { token = "" } = github.keysGiven.at(-1) ?? {};
    expect(token).not.toBe("");
    for (const secret of [token, all.GITHUB_APP_PRIVATE_KEY.slice(40, 80), "@example.com"]) {
      expect(lines.join()).not.toContain(secret);
    }
  });

  it("takes a key that can write only at a press", async () => {
    const { github, askAs, walk } = await start();
    for (const address of ["me", "projects", "paths", "changes", "notices", "status"]) {
      expect((await askAs("lea", address)).status).toBe(200);
    }
    expect(github.keysGiven.map(({ permissions }) => permissions)).toMatchObject([
      { contents: "read" },
    ]);
    await walk("lea", "project", answers);
    expect(github.keysGiven.map(({ permissions }) => permissions)).toMatchObject([
      { contents: "read" },
      { contents: "write" },
    ]);
  });

  it("takes no key that can write for who has no access, or not the right", async () => {
    const { github, askAs, walk, jsonAs } = await start();
    await walk("lea", "project", answers);
    const before = github.keysGiven.length;
    await askAs("kim", "paths/project/press", { answers, seen: "" });
    const wanted = { what: "project:garden" };
    await jsonAs("sam", "paths/retire/press", { answers: wanted, seen: "", typed: "garden" });
    expect(github.keysGiven).toHaveLength(before);
  });

  it("does nothing without the right, although its key could", async () => {
    const { github, walk, jsonAs } = await start();
    await walk("lea", "project", answers);
    const wanted = { what: "project:garden" };
    const { seen } = await jsonAs("lea", "paths/retire/prepare", { answers: wanted });
    const press = { answers: wanted, seen, typed: "garden" };
    expect((await jsonAs("sam", "paths/retire/press", press)).outcome).not.toBe("saved");
    expect(github.pulls).toHaveLength(1);
  });

  it("lets nobody in without a pass, with a GitHub key, or with a pass of its own", async () => {
    const { github, access, askWith, all } = await start();
    const other = await (await exampleAccess(Date.now)).sign({ email: "sam@example.com" });
    const program = await access.sign({ email: undefined, common_name: "the build", sub: "" });
    for (const pass of [undefined, "a.b.c", other, program]) {
      const answer = await askWith(pass, "status", undefined, { ...all, VERSION: { id: "one" } });
      expect(answer.status).toBe(401);
      expect(answer.headers.get("Atrium-Version")).toBe("one");
    }
    const { default: worker } = await import("../src/worker.ts");
    expect((await worker.fetch(send("me"), all as never)).status).toBe(401);
    expect(github.keysGiven).toEqual([]);
  });

  it("lets a terminal in by its pass alone, and hands its session to nobody", async () => {
    const { github, lines, all, as } = await start();
    const worker = (await import("../src/worker.ts")).default;
    const ask = async (pass?: string) => {
      const request = send("me", undefined, "Bearer oauth:a-session");
      if (pass) request.headers.set("Cf-Access-Jwt-Assertion", pass);
      return worker.fetch(request, all as never);
    };
    expect((await ask()).status).toBe(401);
    expect(await (await ask(await as("lea@example.com"))).json()).toMatchObject({ name: "lea" });
    expect(JSON.stringify([github.keysGiven, lines])).not.toContain("a-session");
  });

  it("lets in nobody that the platform gave no name", async () => {
    const { askWith, as } = await start();
    const answer = await askWith(await as("kim@example.com"), "projects");
    expect(answer.status).toBe(409);
    expect(await answer.text()).toContain("has no access yet");
    expect((await askWith(await as("kim@example.com"), "passkeys/ask", {})).status).toBe(409);
  });

  it("lets nobody in while Cloudflare Access does not answer", async () => {
    const { access, github, as, askWith } = await start();
    const pass = await as("lea@example.com");
    access.goAway();
    const answer = await askWith(pass, "me");
    expect(answer.status).toBe(503);
    expect(await answer.text()).toContain("Cloudflare Access does not answer");
    expect(github.keysGiven).toEqual([]);
  });

  it("opens to nobody while it is only half set up, and says what is missing", async () => {
    const { all, askWith, as } = await start();
    const pass = await as("lea@example.com");
    const needed = Object.keys(all).filter((name) => !name.startsWith("CLOUDFLARE_"));
    for (const name of needed) {
      const answer = await askWith(pass, "me", undefined, { ...all, [name]: undefined as never });
      expect(answer.status).toBe(503);
      expect(await answer.text()).toContain(name);
    }
    for (const wrong of [
      { PEOPLE: "sam" },
      { PEOPLE: "[]" },
      { PEOPLE: '{"a":1}' },
      { PEOPLE: '{"lea@example.com":"lea","Lea@example.com":"sam"}' },
      { TEAM_DOMAIN: "example" },
    ]) {
      expect((await askWith(pass, "me", undefined, { ...all, ...wrong })).status).toBe(503);
    }
  });
});

describe("The versions of a component", () => {
  const withSite = {
    "projects/garden/project.yaml": file(
      "Project",
      "garden",
      "owner: lea\n  members: {}\n  privacy: private\n  runs: cloudflare",
    ),
    "projects/garden/components/site.yaml": file(
      "Component",
      "site",
      "type: web-app\n  repository: github.com/lea/site\n  runs: cloudflare\n  uses: []",
    ),
  };

  type Json = Awaited<ReturnType<typeof start>>["jsonAs"];
  const newestIn = async (jsonAs: Json, path: "live" | "back") => {
    const { questions = [] } = await jsonAs("lea", `paths/${path}/prepare`, {
      answers: { what: "site" },
    });
    const version = questions.find(({ key }) => key === "version")?.choices[0]?.value;
    return { what: "site", version: version ?? "" };
  };

  it("are live once Cloudflare serves the commit that went in", async () => {
    const { github, site, cloudflare, jsonAs, timer, walk } = await start();
    github.push(withSite);
    cloudflare.add("site");
    await timer();
    await walk("lea", "live", await newestIn(jsonAs, "live"));
    const commit = site.head()?.oid ?? "";
    cloudflare.build("site", commit, "running");
    await timer();
    expect(await jsonAs("lea", "changes/lea.site.2")).not.toHaveProperty("noReport");
    cloudflare.build("site", commit, "success");
    await timer();
    expect(await jsonAs("lea", "changes/lea.site.2")).toMatchObject({ state: "done" });
  });

  it("go live and back in its own repository, with a key that writes only there", async () => {
    const { github, site, jsonAs, timer, walk } = await start();
    github.push(withSite);
    await timer();
    const before = github.keysGiven.length;
    const live = await newestIn(jsonAs, "live");
    expect(await walk("lea", "live", live)).toEqual({ outcome: "saved", run: "lea.site.2" });
    expect(site.file("photos.html")).toBe("photos");
    expect(site.head()?.message).toContain('"by":"lea"');
    expect(await jsonAs("lea", "changes/lea.site.2")).toMatchObject({ state: "running" });
    const back = await newestIn(jsonAs, "back");
    expect(await walk("lea", "back", back)).toEqual({ outcome: "saved", run: "lea.site.3" });
    expect(site.file("photos.html")).toBeUndefined();
    expect(site.file("hello.html")).toBe("hello");
    expect(github.pulls).toEqual([]);
    expect(github.keysGiven.slice(before)).toMatchObject([
      { repositories: ["site"], permissions: { contents: "write" } },
      { repositories: ["site"], permissions: { contents: "write" } },
    ]);
  });

  it("move for nobody who may not change the project", async () => {
    const { github, site, jsonAs, timer } = await start();
    github.push(withSite);
    await timer();
    const live = await newestIn(jsonAs, "live");
    const { seen } = await jsonAs("lea", "paths/live/prepare", { answers: live });
    const { outcome } = await jsonAs("sam", "paths/live/press", { answers: live, seen });
    expect(outcome).toBe("look-again");
    expect(site.pulls).toMatchObject([{ state: "MERGED" }, { state: "OPEN" }]);
  });

  it("do not stop the rest while the App may not read where they were deployed", async () => {
    const { github, walk, askAs, timer, lines } = await start({ lacks: "deployments" });
    github.push(withSite);
    await timer();
    const before = github.keysGiven.length;
    for (const address of pages) expect((await askAs("sam", address)).status).toBe(200);
    expect(github.keysGiven).toHaveLength(before);
    expect(await walk("lea", "project", { ...answers, name: "meadow" })).toMatchObject({
      outcome: "saved",
    });
    expect(lines.join()).toContain("gave the App no key: 422");
  });
});

const pages = ["me", "projects", "platform", "paths", "changes", "notices", "status"];

describe("The index of Atrium", () => {
  it("opens every page without a call to GitHub", async () => {
    const { github, askAs, timer } = await start();
    await timer();
    github.goAway();
    for (const address of [...pages, "passkeys"]) {
      expect((await askAs("sam", address)).status).toBe(200);
    }
  });

  it("is filled by the first page when the timer did not come yet", async () => {
    const { askAs } = await start();
    const answers = await Promise.all(pages.map((address) => askAs("sam", address)));
    expect(answers.map(({ status }) => status)).toEqual(pages.map(() => 200));
  });

  it("follows a change behind the page while it moves", async () => {
    const { github, jsonAs, timer, later } = await start();
    await timer();
    const { seen } = await jsonAs("lea", "paths/project/prepare", { answers });
    await jsonAs("lea", "paths/project/press", { answers, seen });
    expect(await jsonAs("lea", "changes/1")).toMatchObject({ state: "saved" });
    github.finishChecks("1");
    const time = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => time + 11_000);
    expect(await jsonAs("lea", "changes/1")).toMatchObject({ state: "saved" });
    expect(later).toHaveLength(1);
    await Promise.all(later);
    expect(await jsonAs("lea", "changes/1")).toMatchObject({ state: "running" });
    expect(JSON.stringify(await jsonAs("lea", "projects"))).toContain("garden");
    vi.restoreAllMocks();
  });

  it("closes on GitHub what stopped", async () => {
    const { github, jsonAs, timer } = await start();
    const { seen } = await jsonAs("lea", "paths/project/prepare", { answers });
    await jsonAs("lea", "paths/project/press", { answers, seen });
    github.finishChecks("1", "files");
    github.wait(300_000);
    const time = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => time + 300_000);
    await timer();
    vi.restoreAllMocks();
    expect(github.pulls).toMatchObject([{ state: "CLOSED" }]);
    expect(await jsonAs("lea", "changes/1")).toMatchObject({ state: "stopped" });
  });

  it("closes nothing behind a page, which has no time for it", async () => {
    const { github, jsonAs, later } = await start();
    const { seen } = await jsonAs("lea", "paths/project/prepare", { answers });
    await jsonAs("lea", "paths/project/press", { answers, seen });
    github.finishChecks("1", "files");
    github.wait(300_000);
    const time = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => time + 300_000);
    await jsonAs("lea", "changes/1");
    expect(later).toHaveLength(1);
    await Promise.all(later);
    vi.restoreAllMocks();
    expect(github.pulls).toMatchObject([{ state: "OPEN" }]);
    expect(await jsonAs("lea", "changes/1")).toMatchObject({ state: "stopped" });
  });

  it("reads the files each time with the timer, also when Git did not change", async () => {
    const { timer, lines } = await start();
    await timer();
    lines.length = 0;
    await timer();
    expect(lines.join()).toContain('"doing":"read"');
  });

  it("says in the log why the timer did not work, and tells no secret", async () => {
    const { github, timer, lines, all } = await start();
    github.goAway();
    await timer();
    expect(lines.join()).toContain('"refresh":"timer"');
    expect(lines.join()).toContain("The network connection was lost");
    expect(lines.join()).not.toContain(all.GITHUB_APP_PRIVATE_KEY.slice(40, 80));
  });

  it("does nothing on the timer while Atrium is not set up", async () => {
    const { github, all } = await start();
    const { default: worker } = await import("../src/worker.ts");
    await worker.scheduled({}, {});
    await worker.scheduled({}, { ...all, PEOPLE: undefined } as never);
    expect(github.keysGiven).toEqual([]);
  });

  it("stops who presses too often, and nobody else", async () => {
    const { github, jsonAs, timer } = await start();
    await timer();
    const press = (who: string) => jsonAs(who, "paths/project/press", { answers, seen: "" });
    for (let time = 0; time < 10; time += 1) await press("lea");
    github.goAway();
    expect(await press("lea")).toMatchObject({
      outcome: "refused",
      obstacle: { title: "You pressed many times in a short while" },
    });
    github.comeBack();
    expect(await press("sam")).toMatchObject({ outcome: "look-again" });
  });
});

describe("A risky change", () => {
  const wanted = { what: "project:garden" };
  const typed = { typed: "garden" };

  it("waits for a passkey, then for its signature", async () => {
    const { github, walk, addPasskey } = await start();
    await walk("lea", "project", answers);
    expect(await walk("lea", "retire", wanted, typed)).toMatchObject({
      outcome: "refused",
      obstacle: { title: "Add a passkey first" },
    });
    const { phone, added } = await addPasskey("lea", "cGhvbmU");
    expect(added).toEqual({ outcome: "added" });
    const asked = await walk("lea", "retire", wanted, typed);
    expect(asked).toMatchObject({ outcome: "confirm", ask: { passkeys: ["cGhvbmU"] } });
    expect(github.pulls).toHaveLength(1);
    const proof = await phone.sign(asked.ask?.challenge ?? "");
    expect(await walk("lea", "retire", wanted, { ...typed, proof })).toEqual({
      outcome: "saved",
      run: "2",
    });
    expect(github.file(garden)).toContain("retired:");
  });

  it("is not confirmed twice by one signature", async () => {
    const { github, walk, addPasskey } = await start();
    await walk("lea", "project", answers);
    const { phone } = await addPasskey("lea", "cGhvbmU");
    const asked = await walk("lea", "retire", wanted, typed);
    const proof = await phone.sign(asked.ask?.challenge ?? "");
    await walk("lea", "retire", wanted, { ...typed, proof });
    await walk("lea", "bring", wanted);
    expect(github.pulls).toHaveLength(3);
    expect(await walk("lea", "retire", wanted, { ...typed, proof })).toMatchObject({
      outcome: "confirm",
    });
  });

  it("is not confirmed by the passkey of somebody else", async () => {
    const { walk, addPasskey } = await start();
    await walk("lea", "project", answers);
    await addPasskey("lea", "cGhvbmU");
    const { phone } = await addPasskey("sam", "c2Ft");
    const asked = await walk("lea", "retire", wanted, typed);
    const proof = await phone.sign(asked.ask?.challenge ?? "");
    expect(await walk("lea", "retire", wanted, { ...typed, proof })).toMatchObject({
      outcome: "refused",
    });
  });
});

describe("The passkeys, kept in D1", () => {
  it("say in the log why they cannot be read", async () => {
    const { all, as, askWith, lines } = await start();
    const broken = {
      ...database,
      prepare: database.prepare.bind(database),
      batch: async () => {
        throw new Error("D1 is away");
      },
    };
    const pass = await as("lea@example.com");
    const answer = await askWith(pass, "passkeys", undefined, { ...all, PASSKEYS: broken });
    expect(answer.status).toBe(503);
    expect(lines.join()).toContain("D1 is away");
  });

  it("are listed for their owner only, and a second one needs the first", async () => {
    const { jsonAs, addPasskey } = await start();
    expect(await jsonAs("lea", "passkeys")).toEqual({ possible: true, passkeys: [] });
    const { phone } = await addPasskey("lea", "cGhvbmU");
    expect(await jsonAs("lea", "passkeys")).toEqual({
      possible: true,
      passkeys: [{ addedAt: expect.any(String) }],
    });
    expect(await jsonAs("sam", "passkeys")).toMatchObject({ passkeys: [] });
    const laptop = await exampleAuthenticator(origin, { id: "bGFwdG9w" });
    const { challenge = "" } = await jsonAs("lea", "passkeys/ask", {});
    const made = await laptop.make(challenge);
    const asked = await jsonAs("lea", "passkeys", { made });
    expect(asked).toMatchObject({ outcome: "confirm" });
    const proof = await phone.sign(asked.ask?.challenge ?? "");
    expect(await jsonAs("lea", "passkeys", { made, proof })).toEqual({ outcome: "added" });
    expect((await jsonAs("lea", "passkeys")).passkeys).toHaveLength(2);
  });

  it("belong to one person each, and the first one is the first only once", async () => {
    const { keptInD1 } = await import("@atrium/adapters/passkeys");
    const kept = keptInD1(database);
    const passkey = { id: "one", algorithm: -7, key: "key", addedAt: "2026-12-29" };
    const first = { onlyAsFirst: true };
    expect(await kept.add("lea", passkey, first)).toBe(true);
    expect(await kept.add("sam", passkey, first)).toBe(false);
    expect(await kept.add("lea", { ...passkey, id: "two" }, first)).toBe(false);
    expect(await kept.add("lea", { ...passkey, id: "two" }, { onlyAsFirst: false })).toBe(true);
    expect(await kept.of("lea")).toHaveLength(2);
    expect(await kept.of("sam")).toEqual([]);
  });

  it("are taken as JSON only, so that no other site can send one", async () => {
    const { askWith, as, all } = await start();
    const pass = await as("lea@example.com");
    expect((await askWith(pass, "passkeys", { made: 1 })).status).toBe(400);
    expect((await askWith(pass, "passkeys", { made: "x", proof: 1 })).status).toBe(400);
    const request = send("passkeys/ask", {}, "");
    request.headers.set("Cf-Access-Jwt-Assertion", pass);
    request.headers.set("Content-Type", "text/plain");
    const { default: worker } = await import("../src/worker.ts");
    expect((await worker.fetch(request, all as never)).status).toBe(415);
  });
});
