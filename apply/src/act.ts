import type { ResourceType } from "@atrium/core";
import type { Cloudflare } from "cloudflare";
import { mark, storeTags } from "./found.ts";
import type { Step } from "./plan.ts";

type AppParams = Cloudflare.ZeroTrust.Access.ApplicationCreateParams;

const location = "weur";

export function actOn(cloudflare: Cloudflare, account_id: string, ids: Map<string, string>) {
  const { access } = cloudflare.zeroTrust;

  const give = async (
    project: string,
    resource_type: (typeof storeTags)[ResourceType] | "worker" | "access_application",
    resource_id: string | undefined,
  ) => {
    if (!resource_id) throw new Error("Cloudflare gave no ID for what it made");
    await cloudflare.resourceTagging.accountTags.update({
      account_id,
      resource_id,
      resource_type,
      tags: { [mark]: project },
    });
    return resource_id;
  };

  const make: Record<ResourceType, (name: string) => Promise<string | undefined>> = {
    database: async (name) =>
      (await cloudflare.d1.database.create({ account_id, name, primary_location_hint: location }))
        .uuid,
    "file-storage": async (name) =>
      (await cloudflare.r2.buckets.create({ account_id, name, locationHint: location })).name,
    queue: async (name) =>
      (await cloudflare.queues.create({ account_id, queue_name: name })).queue_id,
    cache: async (name) => (await cloudflare.kv.namespaces.create({ account_id, title: name })).id,
  };

  const guard = async (
    { project, door }: { project: string; door?: string },
    rule: string | undefined,
    where: object,
  ) => {
    const app = {
      account_id,
      type: "self_hosted",
      app_launcher_visible: false,
      policies: rule === undefined ? [] : [{ id: rule, precedence: 1 }],
      ...where,
    } as AppParams;
    if (door !== undefined) {
      await access.applications.update(door, app);
      return;
    }
    const made = await access.applications.create(app);
    await give(project, "access_application", "id" in made ? made.id : undefined);
  };

  return async (step: Step): Promise<void> => {
    switch (step.do) {
      case "make worker": {
        const { name, project } = step;
        const { id } = await cloudflare.workers.beta.workers.create({
          account_id,
          name,
          subdomain: { enabled: false, previews_enabled: false },
        });
        ids.set(name, await give(project, "worker", id));
        return;
      }
      case "make store":
        await give(step.project, storeTags[step.type], await make[step.type](step.name));
        return;
      case "guard address":
        await guard(step, step.rule, {
          name: `Atrium: ${step.address}`,
          domain: step.address,
          destinations: [{ type: "public", uri: step.address }],
        });
        return;
      case "guard worker": {
        const worker_id = ids.get(step.worker);
        if (!worker_id) throw new Error(`Cloudflare has no Worker called ${step.worker}`);
        await guard(step, step.rule, {
          name: `Atrium: ${step.worker}`,
          destinations: [{ type: "worker", worker_id }],
        });
        return;
      }
      case "attach":
        await cloudflare.workers.domains.update({
          account_id,
          hostname: step.address,
          service: step.worker,
          zone_id: step.zone,
        });
        return;
      case "detach":
        await cloudflare.workers.domains.delete(step.domain, { account_id });
        return;
      case "unguard":
        await access.applications.delete(step.door, { account_id });
        return;
    }
  };
}
