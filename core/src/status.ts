import { type Adapters, type Port, ports } from "./ports.ts";

export interface PortStatus {
  port: Port;
  tool: string;
  works: boolean;
}

export function status(adapters: Adapters): Promise<PortStatus[]> {
  return Promise.all(
    ports.map(async (port) => {
      const adapter = adapters[port];
      return { port, tool: adapter.tool, works: await adapter.works().catch(() => false) };
    }),
  );
}
