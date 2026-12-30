import type { ResourceType, Wanted } from "@atrium/core";
import type { Cloudflare } from "cloudflare";
import { type Found, mark, startMark, storeTags, type Tag } from "./found.ts";
import type { Step } from "./plan.ts";

type App = Cloudflare.ZeroTrust.Access.ApplicationCreateParams;
type Domain = Cloudflare.Workers.DomainUpdateParams & { override_existing_origin?: true };

const location = "weur";

export type Act = (project: string, step: Step) => Promise<void>;

export function actOn(
  cloudflare: Cloudflare,
  account_id: string,
  { workers, leads }: Found,
  { started }: Wanted,
): Act {
  const { access } = cloudflare.zeroTrust;
  const workerIds = new Map(workers.map(({ name, id }) => [name, id]));
  const doorIds = new Map<string, string>();

  const give = async (
    project: string,
    resource_type: Tag,
    resource_id: string | undefined,
    behind?: string,
  ) => {
    if (!resource_id) throw new Error("Cloudflare gave no ID for what it made");
    const since = started.has(project)
      ? started.get(project)
      : workers.find((one) => one.project === project && one.name === behind)?.started;
    await cloudflare.resourceTagging.accountTags.update({
      account_id,
      resource_id,
      resource_type,
      tags: { [mark]: project, ...(since === undefined ? {} : { [startMark]: since }) },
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
    project: string,
    { door, rule }: { door?: string; rule?: string },
    name: string,
    behind: string | undefined,
    where: Pick<Extract<App, { domain: string }>, "destinations"> & { domain?: string },
  ) => {
    const app = {
      account_id,
      type: "self_hosted",
      name: `Atrium: ${name}`,
      app_launcher_visible: false,
      policies: rule === undefined ? [] : [{ id: rule, precedence: 1 }],
      ...where,
    } as App;
    const known = door ?? doorIds.get(name);
    if (known !== undefined) {
      await access.applications.update(known, app);
      return;
    }
    const made = await access.applications.create(app);
    const id = ("id" in made && made.id) || "";
    try {
      doorIds.set(name, await give(project, "access_application", id, behind));
    } catch (error) {
      if (id) await access.applications.delete(id, { account_id });
      throw error;
    }
  };

  return async (project, step) => {
    switch (step.do) {
      case "make worker": {
        const { id } = await cloudflare.workers.beta.workers.create({
          account_id,
          name: step.name,
          subdomain: { enabled: false, previews_enabled: false },
        });
        workerIds.set(step.name, await give(project, "worker", id));
        return;
      }
      case "make store":
        await give(project, storeTags[step.type], await make[step.type](step.name));
        return;
      case "guard address": {
        const { address } = step;
        const destinations = [{ type: "public" as const, uri: address }];
        const behind = leads.find((lead) => lead.address === address)?.worker;
        await guard(project, step, address, behind, { domain: address, destinations });
        return;
      }
      case "guard worker": {
        const worker_id = workerIds.get(step.worker);
        if (!worker_id) throw new Error(`Cloudflare has no Worker called ${step.worker}`);
        await guard(project, step, step.worker, step.worker, {
          destinations: [{ type: "worker", worker_id }],
        });
        return;
      }
      case "attach": {
        const domain: Domain = {
          account_id,
          hostname: step.address,
          service: step.worker,
          zone_id: step.zone,
          enabled: true,
          ...(step.moves ? { override_existing_origin: true } : {}),
        };
        await cloudflare.workers.domains.update(domain);
        return;
      }
      case "detach":
        await cloudflare.workers.domains.delete(step.domain, { account_id });
        return;
    }
  };
}
