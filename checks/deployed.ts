import { setTimeout } from "node:timers/promises";
import { passOf, versionIn, whyNotLive } from "./deployment.ts";

const { ATRIUM_URL: address = "", DEPLOYED: said = "" } = process.env;
const version = versionIn(said);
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
