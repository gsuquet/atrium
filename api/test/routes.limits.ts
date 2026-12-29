import { openPretend } from "@atrium/adapters/pretend";
import { describe, expect, it } from "vitest";
import limits from "../../limits.json" with { type: "json" };
import { createAtrium } from "../src/atrium.ts";
import {
  answers,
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
const endpoint = { what: "web-0-0", name: "web.example.com", who: "internet" };
const pullRequestsOfOthers = 300;
const changes = 100;

async function busyGitHub() {
  const github = exampleGitHub({ files, people });
  const atrium = createAtrium({ pretend, repository, fetch: github.fetch }, () => {});
  const prepared = await atrium(send("paths/project/prepare", { answers }));
  const { seen } = (await prepared.json()) as { seen: string };
  await atrium(send("paths/project/press", { answers, seen }));
  const [first] = github.pulls;
  const record = github.head()?.message ?? "";
  for (let made = 1; made < changes; made += 1) {
    github.branch(`atrium/${made}`);
    github.push({}, record, `atrium/${made}`);
    github.propose({ branch: `atrium/${made}` }).state = first?.state ?? "OPEN";
  }
  github.branch("by-hand");
  for (let made = 0; made < pullRequestsOfOthers; made += 1) {
    github.propose({ branch: "by-hand", body: "A long story. ".repeat(500) });
  }
  return github;
}

async function measured(address: string, asked?: Record<string, string>) {
  const github = await busyGitHub();
  const answersOfGitHub: string[] = [];
  const recorded = createAtrium(
    {
      pretend,
      repository,
      fetch: async (url, init) => {
        const answer = await github.fetch(url, init);
        answersOfGitHub.push(await answer.clone().text());
        return answer;
      },
    },
    () => {},
  );
  const body = asked && { answers: asked, seen: "" };
  if (body && address.endsWith("press")) {
    const prepared = await recorded(send(address.replace("press", "prepare"), body));
    Object.assign(body, await prepared.json(), { answers: asked });
  }
  answersOfGitHub.length = 0;
  const first = await recorded(send(address, body));
  expect(first.status).toBe(200);
  if (address.endsWith("press")) expect(await first.json()).toMatchObject({ outcome: "saved" });
  const calls = answersOfGitHub.length;

  let next = 0;
  const replayed = createAtrium(
    {
      pretend,
      repository,
      fetch: async () => {
        next += 1;
        return new Response(answersOfGitHub[(next - 1) % calls]);
      },
    },
    () => {},
  );
  const times: number[] = [];
  for (let run = 0; run < runs; run += 1) {
    const request = send(address, body);
    const start = process.cpuUsage();
    const answer = await replayed(request);
    const { user, system } = process.cpuUsage(start);
    times.push((user + system) / 1000);
    expect(answer.status).toBe(200);
  }
  times.sort((one, other) => one - other);
  return { calls, milliseconds: times[(runs - 1) / 2] ?? Number.POSITIVE_INFINITY };
}

describe(`With ${projects} projects of ${componentsOfEach} components each`, () => {
  it.each([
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
  ] as [string, Record<string, string>?][])("%s stays under the limits", async (...route) => {
    const { calls, milliseconds } = await measured(...route);
    console.log(`${route[0]}: ${calls} calls to GitHub, ${milliseconds.toFixed(1)} ms`);
    expect(calls).toBeLessThanOrEqual(limits.routeCallsToGitHub);
    expect(milliseconds).toBeLessThanOrEqual(limits.routeProcessorMilliseconds);
  });
});
