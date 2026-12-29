import { Dynamic } from "@solidjs/web";
import { createEffect, createMemo, Errored, Loading, Show } from "solid-js";
import { Blocked } from "./api.ts";
import { AtriumContext, createAtrium } from "./atrium.ts";
import { Skeleton } from "./components/Message.tsx";
import { address, listenToLinks } from "./router.ts";
import { routeFor, usualPages } from "./routes.ts";
import { loadQuietly } from "./shell/newRelease.ts";
import { NothingHere, Problem } from "./shell/Problem.tsx";
import { Shell } from "./shell/Shell.tsx";

function getUsualPagesReady() {
  for (const page of usualPages) {
    loadQuietly(page.preload, () => routeFor(location.pathname)?.page === page);
  }
}

export function App() {
  const atrium = createAtrium();
  listenToLinks();
  createEffect(atrium.projects, {
    effect: () => {
      const soon = setTimeout(getUsualPagesReady, 1000);
      addEventListener("online", getUsualPagesReady);
      return () => {
        clearTimeout(soon);
        removeEventListener("online", getUsualPagesReady);
      };
    },
    error: () => undefined,
  });
  const route = createMemo(() => routeFor(address().path));
  const key = createMemo(() => {
    const found = route();
    return found ? JSON.stringify([found.pattern.replace(`/${found.tab}`, ""), found.params]) : "?";
  });
  const isOnlyForOthers = () => {
    if (route()?.section !== "Platform") return false;
    try {
      return !atrium.me().runsPlatform;
    } catch {
      return false;
    }
  };
  return (
    <AtriumContext value={atrium}>
      <Shell section={route()?.section} onAPath={route()?.onAPath}>
        <Show when={key()} keyed>
          {(_) => (
            <Errored
              fallback={(error, reset) => (
                <Problem
                  error={error()}
                  notForYou={error() instanceof Blocked && isOnlyForOthers()}
                  onRetry={() => {
                    atrium.again();
                    reset();
                  }}
                />
              )}
            >
              <Loading fallback={<Skeleton />}>
                <Show when={atrium.me() && route()} fallback={<NothingHere />}>
                  {(found) => (
                    <Dynamic component={found().page} params={found().params} tab={found().tab} />
                  )}
                </Show>
              </Loading>
            </Errored>
          )}
        </Show>
      </Shell>
    </AtriumContext>
  );
}
