import { ports } from "@atrium/core";
import { keepsTheContractOf } from "../contract.ts";
import { pretend } from "./index.ts";

for (const port of ports) {
  keepsTheContractOf(port, pretend[port]);
}
