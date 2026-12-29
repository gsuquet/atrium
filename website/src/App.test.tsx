import { render } from "@solidjs/web";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App.tsx";

let close = () => {};

function open(answer: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(answer));
  const root = document.createElement("div");
  document.body.append(root);
  const dispose = render(() => <App />, root);
  close = () => {
    dispose();
    root.remove();
  };
  return root;
}

afterEach(() => {
  close();
  vi.unstubAllGlobals();
});

it("shows each port, its tool and whether it works", async () => {
  const root = open(async () =>
    Response.json({
      ports: [
        { port: "code", tool: "pretend", works: true },
        { port: "cost", tool: "pretend", works: false },
      ],
    }),
  );
  await vi.waitFor(() => {
    const rows = [...root.querySelectorAll("li")].map((row) => row.textContent);
    expect(rows).toEqual(["codepretendWorks", "costpretendFailed"]);
  });
  expect(fetch).toHaveBeenCalledWith("/api/v1/status");
});

it("says so when Atrium does not answer", async () => {
  const root = open(async () => new Response(null, { status: 503 }));
  await vi.waitFor(() => {
    expect(root.querySelector("[role=alert]")?.textContent).toContain("Atrium does not answer");
  });
});
