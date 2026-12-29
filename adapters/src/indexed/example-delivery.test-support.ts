import type { DeliveryStart } from "../contract.ts";
import type { Database } from "../database.ts";
import { storefrontOfGarden, versionsOfGarden } from "../pretend/example-garden.test-support.ts";
import { createPretend } from "../pretend/index.ts";
import { createIndexedDelivery, keptDeliveryInD1, keptInD1 } from "./index.ts";

const place = "example/projects";

export function exampleDelivery(database: Database): DeliveryStart {
  const { adapters, finishChecks, deliver } = createPretend({ versions: versionsOfGarden });
  const { code, delivery: source } = adapters;
  let clock = 0;
  const { delivery, refresh } = createIndexedDelivery({
    source,
    kept: keptDeliveryInD1(database, place),
    behind: () => {},
    now: () => clock,
  });
  return {
    adapters: { code, delivery },
    repository: storefrontOfGarden,
    another: "code.example.com/lea/orders",
    component: "storefront",
    settle: finishChecks,
    async deliver(id, progress) {
      deliver(id, progress);
      const change = await code.change(id);
      if (change?.state !== "merged") throw new Error(`Change ${id} is not merged`);
      clock = Date.parse(change.at);
      await keptInD1(database, place).keep({
        ...{ askedAt: clock, isWhole: true, works: true, isMoving: false, gone: [] },
        ...{ changes: [{ change, isOpen: false }] },
      });
      await refresh();
    },
  };
}
