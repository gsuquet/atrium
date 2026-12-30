import type { MergedChange, Pressed, Progress } from "@atrium/core";
import { describe, expect, it } from "vitest";
import { type DeliveryStart, keepsTheContractOf, keepsTheContractOfDelivery } from "../contract.ts";
import { storefrontOfGarden, versionsOfGarden } from "../pretend/example-garden.test-support.ts";
import { createPretend } from "../pretend/index.ts";
import { account, exampleCloudflare, token } from "./example-cloudflare.test-support.ts";
import { createCloudflareWorkers, type Setting } from "./index.ts";

const noFiles = async () => new Map<string, Progress>();

function start(more: Partial<Setting> = {}) {
  const cloudflare = exampleCloudflare();
  const told: string[] = [];
  const delivery = createCloudflareWorkers({
    account,
    token,
    files: noFiles,
    fetch: cloudflare.fetch,
    tell: ({ doing, fault }) => told.push(fault ? `${doing}: ${fault}` : doing),
    ...more,
  });
  return { cloudflare, delivery, told };
}

const versionChange = (revision: string, things = ["live:shop"], id = "1") =>
  ({
    id,
    state: "merged",
    at: "2026-12-29T12:00:00Z",
    revision,
    repository: "github.com/lea/shop",
    pressed: { project: "shop", things } as unknown as Pressed,
  }) satisfies MergedChange;

const filesChange = (revision: string, id = "1"): MergedChange => {
  const { repository: _, ...change } = versionChange(revision, ["project:garden"], id);
  return change;
};

keepsTheContractOf("delivery", start().delivery);

keepsTheContractOfDelivery("Cloudflare", (): DeliveryStart => {
  const { adapters, finishChecks } = createPretend({ versions: versionsOfGarden });
  const files = new Map<string, Progress>();
  const { cloudflare, delivery } = start({ files: async () => files });
  cloudflare.add("storefront");
  cloudflare.deploy("storefront", cloudflare.upload("storefront"));
  return {
    adapters: { code: adapters.code, delivery },
    repository: storefrontOfGarden,
    another: "code.example.com/lea/orders",
    component: "storefront",
    settle: finishChecks,
    async deliver(id, progress) {
      const change = await adapters.code.change(id);
      if (change?.state !== "merged") throw new Error(`Change ${id} is not merged`);
      if (!change.repository) files.set(change.id, progress);
      else if (progress.state === "building") {
        cloudflare.build("storefront", change.revision, "running");
      } else if (progress.state === "works") {
        cloudflare.build("storefront", change.revision, "success", progress.at);
      } else if (progress.state === "failed") {
        cloudflare.build("storefront", change.revision, "fail");
      }
    },
  };
}, [
  [{ state: "starting" }, { state: "building" }],
  [{ state: "building" }, { state: "works", at: "2026-12-29T12:03:00Z" }],
  [
    { state: "failed", while: "starting", error: "No answer", stillRuns: false },
    {
      state: "failed",
      while: "building",
      error: "Cloudflare could not build storefront",
      stillRuns: true,
    },
  ],
]);

describe("A Worker that Cloudflare builds", () => {
  const progressOf = async (
    prepare: (cloudflare: ReturnType<typeof exampleCloudflare>) => void,
    things?: string[],
  ) => {
    const { cloudflare, delivery } = start();
    cloudflare.add("shop");
    prepare(cloudflare);
    return (await delivery.progress([versionChange("c1", things)])).get("1");
  };

  it.each(["queued", "initializing", "running"] as const)("is building while %s", async (state) => {
    expect(await progressOf((one) => one.build("shop", "c1", state))).toEqual({
      state: "building",
    });
  });

  it.each(["fail", "running", "skipped"] as const)(
    "stays live when its commit is built again: %s",
    async (again) => {
      const found = await progressOf((one) => {
        one.build("shop", "c1", "success", "2026-12-29T12:03:00Z");
        one.build("shop", "c1", again);
      });
      expect(found).toEqual({ state: "works", at: "2026-12-29T12:03:00Z" });
    },
  );

  it("is not live when only a preview of its commit was built", async () => {
    const found = await progressOf((one) => {
      one.build("shop", "c1", "fail");
      one.build("shop", "c1", "success", one.now(), "try-something");
    });
    expect(found).toMatchObject({ state: "failed" });
  });

  it("does not count what was built before the change was merged", async () => {
    const { cloudflare, delivery } = start();
    cloudflare.add("shop");
    cloudflare.build("shop", "c1", "success");
    cloudflare.deploy("shop", cloudflare.upload("shop", { "workers/tag": "c1" }));
    cloudflare.deploy("shop", cloudflare.upload("shop", { "workers/tag": "c2" }));
    const later = { ...versionChange("c1"), at: "2026-12-30T12:00:00Z" };
    expect((await delivery.progress([later])).size).toBe(0);
  });

  it("is still found after many builds", async () => {
    const found = await progressOf((one) => {
      one.build("shop", "c1", "success", "2026-12-29T12:03:00Z");
      for (let later = 2; later < 25; later += 1) one.build("shop", `c${later}`, "success");
    });
    expect(found).toMatchObject({ state: "works" });
  });

  it("works when a failed build was run again", async () => {
    const found = await progressOf((one) => {
      one.build("shop", "c1", "fail");
      one.build("shop", "c1", "success", "2026-12-29T12:09:00Z");
    });
    expect(found).toEqual({ state: "works", at: "2026-12-29T12:09:00Z" });
  });

  it("says that nothing runs when the first build of all fails", async () => {
    expect(await progressOf((one) => one.build("shop", "c1", "fail"))).toMatchObject({
      state: "failed",
      stillRuns: false,
    });
  });

  it.each(["cancelled", "terminated"] as const)("failed when its build was %s", async (outcome) => {
    expect(await progressOf((one) => one.build("shop", "c1", outcome))).toMatchObject({
      state: "failed",
      error: "The build of shop was stopped on Cloudflare",
    });
  });

  it.each(["fail", "skipped"] as const)("works when it was deployed otherwise: %s", async (end) => {
    const found = await progressOf((one) => {
      one.build("shop", "c1", end);
      one.deploy("shop", one.upload("shop", { "workers/tag": "c1" }));
    });
    expect(found).toMatchObject({ state: "works" });
  });

  it("still tells that a build failed when the versions do not answer", async () => {
    const found = await progressOf((one) => {
      one.build("shop", "c1", "fail");
      one.breakAt("versions");
    });
    expect(found).toMatchObject({ state: "failed" });
  });

  it("does not hide that the builds did not answer", async () => {
    await expect(progressOf((one) => one.breakAt("builds"))).rejects.toThrow("answered 500");
  });

  it("does not say that what ran before still runs when a part is already new", async () => {
    const found = await progressOf(
      (one) => {
        one.add("admin");
        for (const name of ["shop", "admin"]) one.deploy(name, one.upload(name));
        one.build("shop", "c1", "success");
        one.build("admin", "c1", "fail");
      },
      ["live:shop", "live:admin"],
    );
    expect(found).toMatchObject({ state: "failed", stillRuns: false });
  });

  it("failed when one component did and another says nothing", async () => {
    const found = await progressOf(
      (one) => {
        one.add("admin");
        one.deploy("shop", one.upload("shop"));
        one.build("shop", "c1", "fail");
        one.build("admin", "c1", "skipped");
      },
      ["live:shop", "live:admin"],
    );
    expect(found).toMatchObject({ state: "failed", stillRuns: true });
  });

  it("allows for clocks that differ by less than a minute", async () => {
    const { cloudflare, delivery } = start();
    cloudflare.add("shop");
    cloudflare.build("shop", "c1", "success");
    const mergedAt = async (at: string) =>
      (await delivery.progress([{ ...versionChange("c1"), at }])).size;
    expect(await mergedAt("2026-12-29T12:00:50Z")).toBe(1);
    expect(await mergedAt("2026-12-29T12:02:00Z")).toBe(0);
  });

  it("gives no report on a build that ended without saying how", async () => {
    expect(await progressOf((one) => one.build("shop", "c1", "unknown"))).toBeUndefined();
  });

  it("gives no report on a build that was skipped, nor on a commit without a build", async () => {
    expect(await progressOf((one) => one.build("shop", "c1", "skipped"))).toBeUndefined();
    expect(await progressOf((one) => one.build("shop", "c2", "success"))).toBeUndefined();
  });

  it("does not take the success of another commit for that of a failed one", async () => {
    const found = await progressOf((one) => {
      one.build("shop", "c1", "fail");
      one.build("shop", "c2", "success");
    });
    expect(found).toMatchObject({ state: "failed" });
  });

  it("works only once every component of the change does, at the time of the last", async () => {
    const both = ["live:shop", "live:admin"];
    const buildBoth =
      (outcome: "running" | "success" | "fail") => (one: ReturnType<typeof exampleCloudflare>) => {
        one.add("admin");
        one.build("shop", "c1", "success", "2026-12-29T12:03:00Z");
        one.build("admin", "c1", outcome, "2026-12-29T12:05:00Z");
      };
    expect(await progressOf(buildBoth("running"), both)).toEqual({ state: "building" });
    expect(await progressOf(buildBoth("fail"), both)).toMatchObject({
      state: "failed",
      stillRuns: false,
    });
    expect(await progressOf(buildBoth("success"), both)).toEqual({
      state: "works",
      at: "2026-12-29T12:05:00Z",
    });
    expect(
      await progressOf((one) => one.build("shop", "c1", "success"), ["live:shop", "live:gone"]),
    ).toBeUndefined();
  });
});

describe("A Worker that something else deploys, with the commit as its tag", () => {
  const started = () => {
    const one = start();
    one.cloudflare.add("shop", { isBuilt: false });
    const progress = async () => (await one.delivery.progress([versionChange("c1")])).get("1");
    return { ...one, progress };
  };

  it("works since the first time that its version served everybody", async () => {
    const { cloudflare, progress } = started();
    const tagged = cloudflare.upload("shop", { "workers/tag": "c1" });
    cloudflare.deploy("shop", tagged, 100, "2026-12-29T12:00:01Z");
    cloudflare.deploy("shop", cloudflare.upload("shop", { "workers/tag": "c2" }));
    cloudflare.deploy("shop", tagged);
    expect(await progress()).toEqual({ state: "works", at: "2026-12-29T12:00:01Z" });
  });

  it("is starting while its version serves nobody, or only some", async () => {
    const { cloudflare, progress } = started();
    cloudflare.deploy("shop", cloudflare.upload("shop"));
    const tagged = cloudflare.upload("shop", { "workers/tag": "c1" });
    expect(await progress()).toEqual({ state: "starting" });
    cloudflare.deploy("shop", tagged, 10);
    expect(await progress()).toEqual({ state: "starting" });
  });

  it("is found also when the key may not read builds", async () => {
    const { cloudflare, progress } = started();
    cloudflare.breakAt("builds");
    cloudflare.deploy("shop", cloudflare.upload("shop", { "workers/tag": "c1" }));
    expect(await progress()).toMatchObject({ state: "works" });
  });

  it("is not starting when other versions went live after it", async () => {
    const { cloudflare, progress } = started();
    cloudflare.deploy("shop", cloudflare.upload("shop"));
    cloudflare.deploy("shop", cloudflare.upload("shop", { "workers/tag": "c1" }), 10);
    cloudflare.deploy("shop", cloudflare.upload("shop"));
    expect(await progress()).toBeUndefined();
  });

  it("gives no report when no version has the commit as its tag", async () => {
    const { cloudflare, progress } = started();
    cloudflare.deploy("shop", cloudflare.upload("shop"));
    expect(await progress()).toBeUndefined();
  });
});

describe("A component that was just added", () => {
  const added = async (
    prepare: (cloudflare: ReturnType<typeof exampleCloudflare>) => void,
    path = "component",
    applied: Progress = { state: "works", at: "2026-12-29T12:01:00Z" },
  ) => {
    const { cloudflare, delivery } = start({ files: async () => new Map([["1", applied]]) });
    prepare(cloudflare);
    const change = filesChange("f1");
    const pressed = { path, things: ["live:shop"] } as unknown as Pressed;
    return (await delivery.progress([{ ...change, pressed }])).get("1");
  };

  it("is live once its files are applied and its code is deployed", async () => {
    const found = await added((one) => {
      one.add("shop");
      one.deploy("shop", one.upload("shop"), 100, "2026-12-29T12:05:00Z");
    });
    expect(found).toEqual({ state: "works", at: "2026-12-29T12:05:00Z" });
  });

  it("is starting while its Worker has no code, and building while it is built", async () => {
    expect(await added((one) => one.add("shop"))).toEqual({ state: "starting" });
    expect(await added((one) => one.add("shop"), "bring")).toEqual({ state: "starting" });
    const building = await added((one) => {
      one.add("shop");
      one.build("shop", "c1", "running");
    });
    expect(building).toEqual({ state: "building" });
  });

  it("is not called starting when the builds do not answer", async () => {
    const found = added((one) => {
      one.add("shop");
      one.build("shop", "c1", "fail");
      one.breakAt("builds");
    });
    await expect(found).rejects.toThrow("answered 500");
  });

  it("failed when its first build did", async () => {
    const found = await added((one) => {
      one.add("shop");
      one.build("shop", "c1", "fail");
    });
    expect(found).toMatchObject({ state: "failed", stillRuns: false });
  });

  it("shows a failed first build also while its address waits for the code", async () => {
    const waits: Progress = { state: "starting" };
    const fails = (one: ReturnType<typeof exampleCloudflare>) => {
      one.add("shop");
      one.build("shop", "c1", "fail");
    };
    expect(await added(fails, "bring", waits)).toMatchObject({ state: "failed" });
    expect(await added((one) => one.add("shop"), "bring", waits)).toEqual(waits);
    expect(await added(() => undefined, "bring", waits)).toEqual(waits);
  });

  it("gives no report when Cloudflare has no such Worker", async () => {
    expect(await added(() => undefined)).toBeUndefined();
  });
});

describe("What it asks", () => {
  it("asks nothing when no version moved", async () => {
    const files = async () => new Map<string, Progress>([["7", { state: "building" }]]);
    const { cloudflare, delivery } = start({ files });
    expect(await delivery.progress([filesChange("f1", "7")])).toEqual(
      new Map([["7", { state: "building" }]]),
    );
    expect(cloudflare.asked).toEqual([]);
  });

  it("asks as much for a hundred changes of a component as for one", async () => {
    const { cloudflare, delivery } = start();
    cloudflare.add("shop");
    cloudflare.deploy("shop", cloudflare.upload("shop"));
    const changes = Array.from({ length: 100 }, (_, index) =>
      versionChange(`c${index}`, ["live:shop"], String(index)),
    );
    cloudflare.build("shop", "c1", "success");
    cloudflare.build("shop", "c2", "fail");
    expect((await delivery.progress(changes)).size).toBe(2);
    expect(cloudflare.asked).toHaveLength(4);
  });

  it("asks for the components of the newest changes only, when there are many", async () => {
    const { cloudflare, delivery } = start();
    const changes = Array.from({ length: 30 }, (_, index) => {
      cloudflare.add(`shop-${index}`);
      cloudflare.build(`shop-${index}`, "c1", "success");
      return versionChange("c1", [`live:shop-${index}`], String(index));
    });
    const found = await delivery.progress(changes);
    expect([...found.keys()]).toEqual(["0", "1", "2", "3", "4"]);
    expect(cloudflare.asked.length).toBeLessThanOrEqual(16);
  });

  it("is not kept from a Worker by newer components that are not there", async () => {
    const { cloudflare, delivery } = start();
    cloudflare.add("shop");
    cloudflare.build("shop", "c1", "success");
    const newer = Array.from({ length: 30 }, (_, index) =>
      versionChange("c2", [`live:gone-${index}`], `gone-${index}`),
    );
    const found = await delivery.progress([...newer, versionChange("c1", ["live:shop"], "shop")]);
    expect([...found.keys()]).toEqual(["shop"]);
  });

  it("asks nobody whether a retired component has its first code", async () => {
    const works: Progress = { state: "works", at: "2026-12-29T12:03:00Z" };
    const { cloudflare, delivery } = start({ files: async () => new Map([["1", works]]) });
    const pressed = { path: "retire", things: ["live:shop"] } as unknown as Pressed;
    const found = await delivery.progress([{ ...filesChange("f1"), pressed }]);
    expect(found.get("1")).toEqual(works);
    expect(cloudflare.asked).toEqual([]);
  });

  it("does not believe an answer that says that it is none", async () => {
    const fetch = async () => Response.json({ success: false, result: [] });
    await expect(start({ fetch }).delivery.works()).rejects.toThrow("Cloudflare gave no result");
  });

  it("says so in the log when an answer has another shape", async () => {
    const { cloudflare } = start();
    cloudflare.add("shop");
    const fetch = (url: string, init: RequestInit) =>
      url.endsWith("/scripts")
        ? cloudflare.fetch(url, init)
        : Promise.resolve(Response.json({ success: true, result: { others: [] } }));
    const { delivery, told } = start({ fetch });
    await expect(delivery.progress([versionChange("c1")])).rejects.toThrow("gave no list");
    for (const doing of ["builds", "versions"]) {
      expect(told).toContain(`${doing}: Cloudflare gave no list`);
    }
  });

  it("gives up when Cloudflare never answers", async () => {
    const fetch = (_: string, { signal }: RequestInit) =>
      new Promise<Response>((_resolve, reject) =>
        signal?.addEventListener("abort", () => reject(signal.reason)),
      );
    await expect(start({ fetch, patience: 5 }).delivery.works()).rejects.toThrow("timeout");
  });

  it("still tells the rest when one tool does not answer", async () => {
    const works: Progress = { state: "works", at: "2026-12-29T12:03:00Z" };
    const { cloudflare, delivery, told } = start({ files: async () => new Map([["1", works]]) });
    for (const name of ["shop", "admin"]) {
      cloudflare.add(name);
      cloudflare.build(name, "c1", "running");
    }
    cloudflare.breakAt(`builds/workers/${"a".repeat(31)}1`);
    const changes = [
      filesChange("f1", "1"),
      versionChange("c1", ["live:shop"], "2"),
      versionChange("c1", ["live:admin"], "3"),
    ];
    expect(await delivery.progress(changes)).toEqual(
      new Map<string, Progress>([
        ["1", works],
        ["3", { state: "building" }],
      ]),
    );
    expect(told).toContain("builds: Cloudflare answered 500");
  });

  it("fails when nothing answers, so that nobody takes silence for an answer", async () => {
    const { cloudflare, delivery } = start();
    cloudflare.breakAt("workers");
    await expect(delivery.progress([versionChange("c1")])).rejects.toThrow("answered 500");
  });

  it("works with a key that reads, and not with another", async () => {
    expect(await start().delivery.works()).toBe(true);
    await expect(start({ token: "another" }).delivery.works()).rejects.toThrow("answered 403");
  });

  it("never tells the key when the key itself is wrong", async () => {
    const { delivery, told } = start({ token: "secret\nkey" });
    await expect(delivery.works()).rejects.toThrow("The key of Cloudflare cannot be read");
    expect(told.join()).not.toContain("secret");
  });

  it("never lets the name of a component change what is asked", async () => {
    const { cloudflare, delivery } = start();
    cloudflare.add("shop");
    await delivery.progress([versionChange("c1", ["live:../../user/tokens", "live:toString"])]);
    expect(cloudflare.asked).toEqual(["workers/scripts"]);
  });
});

describe("The key of Cloudflare", () => {
  it.each([
    [{ token: "" }, "Atrium has no key for Cloudflare"],
    [{ account: "" }, "Atrium has no account for Cloudflare"],
    [{ token: "two words" }, "The key of Cloudflare cannot be read"],
  ])("is never sent when the settings are %o, and the log says why", async (wrong, why) => {
    const { cloudflare, delivery, told } = start(wrong);
    await expect(delivery.works()).rejects.toThrow(why);
    expect(cloudflare.asked).toEqual([]);
    expect(told).toEqual([`workers: ${why}`]);
  });

  it("does not work for an account that is not there", async () => {
    const { delivery, told } = start({ account: "f".repeat(32) });
    expect(await delivery.works()).toBe(false);
    expect(told).toContain("workers: Cloudflare does not know this account");
  });
});
