import { enter, type Following } from "./look.ts";
import type { Obstacle } from "./path.ts";
import { type Adapter, type Adapters, type Port, ports } from "./ports.ts";

export interface PortStatus {
  port: Port;
  tool: string;
  works: boolean;
}

async function worksNow(adapter: Adapter): Promise<boolean> {
  try {
    return await adapter.works();
  } catch {
    return false;
  }
}

export async function status(
  adapters: Adapters,
  { who }: Following,
): Promise<PortStatus[] | Obstacle> {
  const entered = await enter(adapters, who);
  if ("obstacle" in entered) return entered.obstacle;
  return Promise.all(
    ports.map(async (port) => {
      const adapter = adapters[port];
      return { port, tool: adapter.tool, works: await worksNow(adapter) };
    }),
  );
}
