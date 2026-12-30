import { setTimeout } from "node:timers/promises";
import { deploymentIn, passOf, whyNotLive } from "./deployment.ts";

const { address, version } = deploymentIn(process.env.DEPLOYED ?? "");
const why = await whyNotLive({
  ask: (path) =>
    fetch(new URL(path, address), {
      headers: passOf(process.env),
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    }),
  version,
  pause: () => setTimeout(3000),
  now: Date.now,
  patience: 180_000,
});
if (why) throw new Error(`Version ${version} is not live on ${address}: ${why}`);
console.log(`Version ${version} of Atrium answers on ${address}`);
