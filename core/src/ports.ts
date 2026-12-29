export const ports = [
  "code",
  "runtime",
  "delivery",
  "sign-in",
  "secrets",
  "signals",
  "cost",
] as const;

export type Port = (typeof ports)[number];

export interface Adapter {
  tool: string;
  works(): Promise<boolean>;
}

export type Adapters = Record<Port, Adapter>;
