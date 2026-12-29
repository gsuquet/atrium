import { For, Show } from "solid-js";
import { Press, type PressTarget } from "./Press.tsx";
import { type Status, StatusShape } from "./StatusMark.tsx";
import { ToolLogo } from "./ToolLogo.tsx";
import "./layers.css";
import "./Plane.css";

export function Plane(props: {
  title: string;
  detail: string;
  tone: "coral" | "sky" | "azure" | "cobalt" | "navy";
  boxes: readonly ({ name: string; detail: string; status?: Status } & PressTarget)[];
}) {
  return (
    <section class={["plane", "layer", props.tone]}>
      <h3>{props.title}</h3>
      <p>{props.detail}</p>
      <ul>
        <For each={props.boxes} keyed={(box) => box.name}>
          {(box) => (
            <li>
              <Press {...box()} class={["box", box().status ? "inset" : "missing"]}>
                <ToolLogo tool={box().name} />
                <span>
                  <strong>{box().name}</strong>
                  <small>
                    {box().detail}
                    <Show when={box().status}>
                      {(status) => (
                        <span class={{ unseen: status().state === "works" }}>
                          , {status().word}
                        </span>
                      )}
                    </Show>
                  </small>
                </span>
                <Show when={box().status}>
                  {(status) => <StatusShape state={status().state} />}
                </Show>
              </Press>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}
