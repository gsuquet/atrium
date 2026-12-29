import type { FaultSeen } from "@atrium/core";
import { For } from "solid-js";
import { Card } from "../components/Card.tsx";
import { mistake } from "./state.ts";

export function Faults(props: { faults: readonly FaultSeen[] }) {
  return (
    <For each={props.faults} keyed={(fault) => fault.path}>
      {(fault) => (
        <Card title="A file has a mistake" status={mistake}>
          {fault().path}: {fault().text}. Correct it in Git first.
        </Card>
      )}
    </For>
  );
}
