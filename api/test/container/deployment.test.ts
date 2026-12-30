import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deploymentIn, passOf, whyNotLive } from "../../../checks/deployment.ts";
import settings from "../../wrangler.jsonc?raw";
import { start } from "../example-atrium.test-support.ts";

const line = (fields: object) => JSON.stringify(fields);
const deployed = { type: "deploy", version_id: "version-1" };
const session = line({ type: "wrangler-session", version: 1 });

describe("What Wrangler reports", () => {
  it("names the version and its address on workers.dev", () => {
    const targets = ["https://atrium.example.com", "https://atrium.sam.workers.dev"];
    expect(deploymentIn(`${session}\n${line({ ...deployed, targets })}\n`)).toEqual({
      address: "https://atrium.sam.workers.dev",
      version: "version-1",
    });
  });

  it.each([
    ["no deployment", session],
    ["no address", line({ ...deployed, targets: [] })],
    ["no version", line({ type: "deploy", targets: ["https://atrium.sam.workers.dev"] })],
  ])("does not pass with %s", (_, report) => {
    expect(() => deploymentIn(report)).toThrow("Wrangler");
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
    expect(passOf({ ACCESS_CLIENT_ID: "id", ACCESS_CLIENT_SECRET: "secret" })).toEqual({
      "CF-Access-Client-Id": "id",
      "CF-Access-Client-Secret": "secret",
    });
    expect(passOf({ ACCESS_CLIENT_ID: "id" })).toEqual({});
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

function run(
  task: readonly [string, ...string[]],
  { npx = "", node }: { npx?: string; node?: string },
  env: Record<string, string>,
) {
  const folder = mkdtempSync(join(tmpdir(), "atrium-"));
  const asked = join(folder, "asked");
  writeFileSync(asked, "");
  const command = (name: string, script: string) => {
    writeFileSync(join(folder, name), `#!/bin/sh\n${script}\n`);
    chmodSync(join(folder, name), 0o755);
  };
  command("npx", `echo "$*" >> "${asked}"\n${npx}`);
  if (node) command("node", node);
  const [name, ...words] = task;
  const { status, stdout } = spawnSync(`.mise/tasks/${name}`, words, {
    env: { PATH: `${folder}:${process.env.PATH}`, ...env },
    encoding: "utf8",
  });
  return { status, stdout, asked: readFileSync(asked, "utf8").split("\n").filter(Boolean) };
}

describe("The deployment", () => {
  function deploy({ isLive, env = {} }: { isLive: boolean; env?: Record<string, string> }) {
    const node = `exit ${isLive ? 0 : 1}`;
    const { status, asked } = run(["deploy"], { node }, { WORKERS_CI: "1", ...env });
    return { status, asked };
  }

  it("keeps a version that answers", () => {
    const { status, asked } = deploy({ isLive: true });
    expect(status).toBe(0);
    expect(asked).toEqual([expect.stringMatching(/^wrangler deploy /)]);
  });

  it("goes back when the new version does not answer, for the Worker that it deployed", () => {
    const env = { WRANGLER_CI_OVERRIDE_NAME: "another" };
    const { status, asked } = deploy({ isLive: false, env });
    expect(status).toBe(1);
    expect(asked).toEqual([
      expect.stringMatching(/^wrangler deploy /),
      expect.stringMatching(/^wrangler rollback .*--name another /),
    ]);
  });

  it("runs only at Cloudflare", () => {
    expect(deploy({ isLive: true, env: { WORKERS_CI: "" } })).toEqual({ status: 1, asked: [] });
  });
});

describe("The preview of a branch", () => {
  const address = "https://pr-12-atrium-previews.sam.workers.dev";
  const settled = {
    GITHUB_ACTIONS: "true",
    CLOUDFLARE_ACCOUNT_ID: "account",
    CLOUDFLARE_API_TOKEN: "token",
  };

  function preview({ urls = [address], env = {} }: { urls?: string[]; env?: object }) {
    const report = `${session}\n${line({ type: "preview", preview_urls: urls })}`;
    const npx = `echo noise\n[ "$1" = vite ] || echo '${report}' > "$WRANGLER_OUTPUT_FILE_PATH"`;
    return run(["preview", "pr-12"], { npx }, { ...settled, ...env });
  }

  it("builds the website, then tells only the address", () => {
    const { status, stdout, asked } = preview({});
    expect(status).toBe(0);
    expect(stdout).toBe(`url=${address}\n`);
    expect(asked).toEqual([
      "vite build website",
      expect.stringMatching(/^wrangler preview .*--worker-name atrium-previews --name pr-12$/),
    ]);
  });

  it("fails when Cloudflare gives no address", () => {
    expect(preview({ urls: [] })).toMatchObject({ status: 1, stdout: "" });
  });

  it.each(Object.keys(settled))("does nothing without %s", (name) => {
    expect(preview({ env: { [name]: "" } })).toMatchObject({ status: 1, asked: [] });
  });
});

it("has the settings that a deployment and a preview need", () => {
  expect(JSON.parse(settings)).toMatchObject({
    name: "atrium",
    assets: { run_worker_first: ["/api/*"] },
    observability: { logs: { invocation_logs: false } },
    previews: {},
    version_metadata: { binding: "VERSION" },
    workers_dev: true,
  });
});
