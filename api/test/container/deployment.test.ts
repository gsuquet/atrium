import { load } from "js-yaml";
import { describe, expect, it } from "vitest";
import deploy from "../../../.github/workflows/deploy.yml?raw";
import preview from "../../../.github/workflows/preview.yml?raw";
import { requestTo, versionIn, whyNotLive } from "../../../checks/deployment.ts";
import settings from "../../wrangler.jsonc?raw";
import { start } from "../example-atrium.test-support.ts";

const said = `Uploaded atrium (2.10 sec)
Deployed atrium triggers (0.52 sec)
  schedule: */5 * * * *
Current Version ID: 1b2c-3d`;

describe("What Wrangler says", () => {
  it("names the version", () => {
    expect(versionIn(said)).toBe("1b2c-3d");
  });

  it("does not pass without a version", () => {
    expect(() => versionIn("Uploaded atrium (2.10 sec)")).toThrow("Wrangler");
  });
});

describe("The look at a new version", () => {
  const page = () => new Response("<!doctype html>");
  const look = (answers: (path: string, turn: number) => Response | Promise<Response>) => {
    let turn = 0;
    let clock = 0;
    return whyNotLive({
      ask: async (path) => {
        turn += 1;
        return answers(path, turn);
      },
      version: "version-1",
      pause: async () => {
        clock += 3000;
      },
      now: () => clock,
      patience: 15_000,
    });
  };

  it("is content when Atrium and its website answer", async () => {
    const { askAt } = start();
    expect(await look((path) => (path === "/" ? page() : askAt(path)))).toBeUndefined();
  });

  it("is content when Atrium asks to sign in, not when something before it does", async () => {
    const asking = (version: string) =>
      new Response("{}", { status: 401, headers: { "Atrium-Version": version } });
    expect(await look((path) => (path === "/" ? page() : asking("version-1")))).toBeUndefined();
    expect(await look((path) => (path === "/" ? page() : asking("version-0")))).toContain("401");
    expect(await look(() => new Response("", { status: 401 }))).toContain("401");
    expect(await look(() => new Response(null, { status: 302 }))).toContain("302");
  });

  it("shows Cloudflare Access the pass of the build, when there is one", () => {
    const ATRIUM_URL = "https://atrium.example.com";
    const init = { headers: { Authorization: "Bearer key" } };
    const both = { ATRIUM_URL, ACCESS_CLIENT_ID: "id", ACCESS_CLIENT_SECRET: "secret" };
    const request = requestTo("/api/v1/status", both, init);
    expect(request.url).toBe("https://atrium.example.com/api/v1/status");
    expect(Object.fromEntries(request.headers)).toEqual({
      authorization: "Bearer key",
      "cf-access-client-id": "id",
      "cf-access-client-secret": "secret",
    });
    const half = requestTo("/", { ATRIUM_URL, ACCESS_CLIENT_ID: "id" });
    expect(Object.fromEntries(half.headers)).toEqual({});
  });

  it("does not follow Cloudflare Access to its sign-in page", () => {
    expect(requestTo("/", { ATRIUM_URL: "https://atrium.example.com" }).redirect).toBe("manual");
  });

  it("waits until the new version answers instead of the old one", async () => {
    const { askAt } = start();
    const old = () => new Response("{}", { headers: { "Atrium-Version": "version-0" } });
    expect(
      await look((path, turn) => (turn < 4 ? old() : path === "/" ? page() : askAt(path))),
    ).toBeUndefined();
    expect(await look(old)).toContain("version-0");
  });

  it("says what is wrong when the API or the website does not answer", async () => {
    const { askAt } = start();
    expect(await look(() => new Response("", { status: 500 }))).toContain("500");
    expect(await look(() => Promise.reject(new Error("No such host")))).toContain("No such host");
    expect(
      await look((path) => (path === "/" ? new Response("", { status: 404 }) : askAt(path))),
    ).toContain("/ answered 404");
  });

  it("gives up after its patience, even when every answer is slow", async () => {
    let clock = 0;
    const why = await whyNotLive({
      ask: async () => {
        clock += 10_000;
        throw new Error("No answer");
      },
      version: "version-1",
      pause: async () => {},
      now: () => clock,
      patience: 180_000,
    });
    expect(why).toContain("No answer");
    expect(clock).toBeLessThanOrEqual(190_000);
  });
});

interface Step {
  uses?: string;
  if?: string;
  env?: Record<string, string>;
  run?: string;
  with?: { apiToken?: string; command?: string };
}

interface Job {
  if: string;
  environment: { name: string; url: string };
  steps: Step[];
}

function jobIn(workflow: string): Job {
  const [job] = Object.values((load(workflow) as { jobs: Record<string, Job> }).jobs);
  if (!job) throw new Error("The workflow has no job");
  return job;
}

const askedOfWrangler = ({ steps }: Job) =>
  steps.flatMap(({ uses, with: { command } = {} }) =>
    uses?.startsWith("cloudflare/wrangler-action@") && command ? [command] : [],
  );

describe("The workflow that puts Atrium live", () => {
  const job = jobIn(deploy);

  it("runs for main alone, with the key of production", () => {
    expect(load(deploy)).toMatchObject({
      on: { push: { branches: ["main"] } },
      concurrency: { "cancel-in-progress": false },
    });
    expect(job.environment.name).toBe("production");
    expect(job.environment.url).toContain("vars.ATRIUM_URL");
  });

  it("says that nobody looked, and takes nothing back, while Atrium has no address", () => {
    const [warn, look] = job.steps.slice(-3);
    expect(warn).toMatchObject({ if: "vars.ATRIUM_URL == ''" });
    expect(warn?.run).toContain("::warning::");
    expect(look).toMatchObject({ if: "vars.ATRIUM_URL != ''" });
  });

  it("marks the version with its commit, looks at it, and goes back when it does not answer", () => {
    expect(askedOfWrangler(job)).toEqual([
      expect.stringMatching(/^deploy .*--tag \$\{\{ github\.sha \}\}$/),
      expect.stringMatching(/^rollback .*--yes/),
    ]);
    const [look, back] = job.steps.slice(-2);
    expect(look?.run).toBe("node checks/deployed.ts");
    expect(look?.env?.DEPLOYED).toContain("steps.live.outputs.command-output");
    expect(back?.if).toBe(
      "always() && vars.ATRIUM_URL != '' && steps.live.outcome == 'success' && steps.look.outcome != 'success'",
    );
  });
});

describe("The workflow of the previews", () => {
  const job = jobIn(preview);

  it("reaches only the Worker of the previews, with a key of its own", () => {
    expect(job.environment.name).toBe("preview");
    expect(askedOfWrangler(job)).toEqual([
      expect.stringMatching(/^preview .*--worker-name atrium-previews /),
    ]);
  });

  it("gives nothing to a fork or a bot", () => {
    expect(job.if).toContain("head.repo.full_name == github.repository");
    expect(job.if).toContain("user.type != 'Bot'");
  });
});

it("has the settings that a deployment and a preview need", () => {
  expect(JSON.parse(settings)).toMatchObject({
    name: "atrium",
    assets: { run_worker_first: ["/api/*"] },
    observability: { logs: { invocation_logs: false } },
    preview_urls: false,
    previews: {},
    version_metadata: { binding: "VERSION" },
    workers_dev: false,
  });
});
