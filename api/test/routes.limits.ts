import { describe, expect, it } from "vitest";
import { exampleGitHub } from "../../adapters/src/github/example-github.test-support.ts";
import limits from "../../limits.json" with { type: "json" };
import { createAtrium } from "../src/atrium.ts";

const projects = 10;
const componentsOfEach = 4;
const runs = 31;

const files: Record<string, string> = {
  "platform.yaml": `domains: [example.com]
first: cheapest
limits: { projects: 100, cost: 25 }
retired-days: 30
places:
  cloudflare: { name: Cloudflare, previews: true, backups: true, offers: { web-app: 0 } }
`,
  "people/sam.yaml": "runs-platform: true\n",
};
for (let project = 0; project < projects; project += 1) {
  const folder = `projects/project-${project}`;
  files[`${folder}/project.yaml`] =
    "owner: sam\nmembers: { lea: change }\nprivacy: public\nruns: cloudflare\n";
  for (let component = 0; component < componentsOfEach; component += 1) {
    files[`${folder}/components/web-${project}-${component}.yaml`] =
      `type: web-app\nrepository: github.com/sam/web-${project}\nruns: cloudflare\nuses: []\n`;
  }
}

const answers = { name: "garden", audience: "me", need: "nothing", home: "no" };
const send = (address: string, body?: object) =>
  new Request(`https://atrium.example/api/v1/${address}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer key-of-sam", "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

async function measured(address: string, body?: (seen: string) => object) {
  const github = exampleGitHub({ files });
  const answersOfGitHub: string[] = [];
  const recorded = createAtrium(
    {
      repository: "example/projects",
      fetch: async (url, init) => {
        const answer = await github.fetch(url, init);
        answersOfGitHub.push(await answer.clone().text());
        return answer;
      },
    },
    () => {},
  );
  const prepared = await recorded(send("paths/project/prepare", { answers }));
  const { seen } = (await prepared.json()) as { seen: string };
  answersOfGitHub.length = 0;
  const first = await recorded(send(address, body?.(seen)));
  expect(first.status).toBe(200);
  const calls = answersOfGitHub.length;

  let next = 0;
  const replayed = createAtrium(
    {
      repository: "example/projects",
      fetch: async () => {
        next += 1;
        return new Response(answersOfGitHub[(next - 1) % calls]);
      },
    },
    () => {},
  );
  const times: number[] = [];
  for (let run = 0; run < runs; run += 1) {
    const request = send(address, body?.(seen));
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
    ["notices"],
    ["paths/project/prepare", () => ({ answers })],
    ["paths/project/press", (seen: string) => ({ answers, seen })],
  ] as [string, ((seen: string) => object)?][])("%s stays under the limits", async (...route) => {
    const { calls, milliseconds } = await measured(...route);
    console.log(`${route[0]}: ${calls} calls to GitHub, ${milliseconds.toFixed(1)} ms`);
    expect(calls).toBeLessThanOrEqual(limits.routeCallsToGitHub);
    expect(milliseconds).toBeLessThanOrEqual(limits.routeProcessorMilliseconds);
  });
});
