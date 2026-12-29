import type { PortStatus } from "@atrium/core";
import { createMemo, Errored, For, Loading } from "solid-js";

async function readStatus(): Promise<PortStatus[]> {
  const answer = await fetch("/api/v1/status");
  if (!answer.ok) {
    throw new Error(`Atrium does not answer (${answer.status})`);
  }
  const { ports } = await answer.json();
  return ports;
}

function Ports() {
  const ports = createMemo(readStatus);
  return (
    <ul class="ports">
      <For each={ports()}>
        {(row) => (
          <li>
            <strong>{row.port}</strong>
            <span>{row.tool}</span>
            <span class={{ failed: !row.works }}>{row.works ? "Works" : "Failed"}</span>
          </li>
        )}
      </For>
    </ul>
  );
}

export function App() {
  return (
    <>
      <header>
        <picture>
          <source srcset="/logo/atrium-24-dark.svg" media="(prefers-color-scheme: dark)" />
          <img src="/logo/atrium-24.svg" alt="" width="24" height="24" />
        </picture>
        Atrium
      </header>
      <main>
        <h1>Behind Atrium</h1>
        <p>The tools Atrium talks to, and whether they work.</p>
        <Errored
          fallback={
            <p role="alert" class="failed">
              Atrium does not answer. Try again in a moment.
            </p>
          }
        >
          <Loading fallback={<p>Looking…</p>}>
            <Ports />
          </Loading>
        </Errored>
      </main>
    </>
  );
}
