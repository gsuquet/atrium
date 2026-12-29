import type { Adapter, Adapters } from "@atrium/core";

const adapter: Adapter = { tool: "pretend", works: async () => true };

export const pretend: Adapters = {
  code: adapter,
  runtime: adapter,
  delivery: adapter,
  "sign-in": adapter,
  secrets: adapter,
  signals: adapter,
  cost: adapter,
};
