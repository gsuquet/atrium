import { createCloudflareWorkers } from "@atrium/adapters/cloudflare-workers";
import type { MergedChange } from "@atrium/core";
import { expect, it } from "vitest";
import limits from "../../limits.json" with { type: "json" };
import { processorTimeOf } from "./processor-time.test-support.ts";

const workers = 40;
const changes = 100;
const at = "2026-12-29T12:00:00Z";

const otherFields = Object.fromEntries(
  Array.from({ length: 30 }, (_, field) => [`field_${field}`, "0123456789abcdef".repeat(2)]),
);
const revisionOf = (made: number) => String(made).padStart(40, "0");
const list = (length: number, one: (made: number) => object) =>
  Array.from({ length }, (_, made) => ({ ...otherFields, ...one(made) }));
const answerWith = (result: unknown) => JSON.stringify({ success: true, result });

const build = { created_on: at, stopped_on: at, status: "stopped", build_outcome: "fail" };
const versions = [{ version_id: "version", percentage: 100 }];

const buildsOf = (most: number) =>
  list(most, (made) => ({
    ...build,
    build_trigger_metadata: { branch: "main", commit_hash: revisionOf(made) },
  }));
const deploymentsOf = (most: number) => ({
  deployments: list(most, () => ({ created_on: at, versions })),
});

const written = new Map<string, string>();

function answerTo(address: string): string {
  const { pathname, searchParams } = new URL(address);
  const kind = pathname.split("/").at(-1) ?? "";
  const most = Number(searchParams.get("per_page"));
  const found =
    written.get(kind) ??
    answerWith(
      { builds: buildsOf(most), deployments: deploymentsOf(most) }[kind] ??
        list(workers, (made) => ({ id: `web-${made}`, tag: `tag-${made}` })),
    );
  written.set(kind, found);
  return found;
}

const merged = Array.from({ length: changes }, (_, made) => ({
  ...{ id: String(made), state: "merged", at, revision: revisionOf(made % 10) },
  repository: "github.com/sam/web",
  pressed: { path: "live", things: [`live:web-${made % workers}`] },
})) as unknown as MergedChange[];

it("Delivery stays under the limits when every change has to be asked about", async () => {
  let calls = 0;
  const { milliseconds, said } = await processorTimeOf(async () => {
    calls = 0;
    const delivery = createCloudflareWorkers({
      account: "account",
      token: "key-that-reads",
      files: async () => new Map(),
      fetch: async (url) => {
        calls += 1;
        return new Response(answerTo(url));
      },
    });
    return async () => {
      await delivery.works();
      await delivery.progress(merged);
    };
  });
  console.log(`Delivery: ${calls} calls to Cloudflare, ${said}`);
  expect(calls).toBeLessThanOrEqual(limits.deliveryCallsToCloudflare);
  expect(milliseconds).toBeLessThanOrEqual(limits.deliveryProcessorMilliseconds);
});
