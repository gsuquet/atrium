import { spawn } from "node:child_process";
import { launch } from "chrome-launcher";

const givesUpAfter = 30_000;

async function answers(address: string) {
  const until = Date.now() + givesUpAfter;
  while (Date.now() < until) {
    const isThere = await fetch(address).then(
      ({ ok }) => ok,
      () => false,
    );
    if (isThere) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Nothing answers at ${address}`);
}

async function serve(port: number, args: readonly string[], env: NodeJS.ProcessEnv) {
  const address = `http://localhost:${port}`;
  const server = spawn(process.execPath, args, {
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const stop = () => server.kill();
  try {
    await answers(address);
  } catch (error) {
    stop();
    throw error;
  }
  return { address, stop };
}

export const serveContainer = (port: number) =>
  serve(port, ["api/src/container.ts"], { PORT: `${port}` });

export const serveWithPasskeys = (port: number) =>
  serve(port, ["checks/passkey-server.ts"], { PORT: `${port}` });

export const serveWorker = (port: number) =>
  serve(
    port,
    [
      "node_modules/wrangler/bin/wrangler.js",
      "dev",
      "--config=api/wrangler.jsonc",
      `--port=${port}`,
      "--inspector-port=0",
      "--log-level=error",
    ],
    { CLOUDFLARE_CF_FETCH_ENABLED: "false", WRANGLER_SEND_METRICS: "false" },
  );

export const openChrome = () => launch({ chromeFlags: ["--headless=new", "--no-sandbox"] });
