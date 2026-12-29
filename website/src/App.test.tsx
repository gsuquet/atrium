import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App.tsx";
import { open } from "./testing.ts";

function atrium(answer: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(answer));
  return open(() => <App />);
}

afterEach(() => vi.unstubAllGlobals());

it("shows each port, its tool and whether it works", async () => {
  const root = atrium(async () =>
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
  const root = atrium(async () => new Response(null, { status: 503 }));
  await vi.waitFor(() => {
    expect(root.querySelector("[role=alert]")?.textContent).toContain("Atrium does not answer");
  });
});
