import type { Adapter, Port } from "@atrium/core";
import { describe, expect, it } from "vitest";

export function keepsTheContractOf(port: Port, adapter: Adapter) {
  describe(`${adapter.tool}, as the ${port} port`, () => {
    it("names its tool", () => {
      expect(adapter.tool).not.toBe("");
    });

    it("says whether its tool works", async () => {
      expect(await adapter.works()).toBeTypeOf("boolean");
    });
  });
}
