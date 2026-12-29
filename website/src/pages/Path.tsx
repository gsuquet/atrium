import { createMemo, Match, Show, Switch } from "solid-js";
import { NotThere } from "../api.ts";
import { Skeleton } from "../components/Message.tsx";
import { AskStep } from "../path/AskStep.tsx";
import { CheckStep } from "../path/CheckStep.tsx";
import { createWalk, shownIn } from "../path/walk.ts";
import type { PageProps } from "../routes.ts";
import { NothingHere } from "../shell/Problem.tsx";
import "../path/Path.css";

export function Path(props: PageProps) {
  const walk = createWalk(() => props.params.path ?? "");
  const isUnknown = createMemo(() => {
    const problem = walk.problem();
    if (problem instanceof NotThere) return true;
    if (problem && !walk.preparation()) throw problem;
    return false;
  });
  return (
    <Switch fallback={<Skeleton />}>
      <Match when={isUnknown()}>
        <NothingHere what="This path" />
      </Match>
      <Match when={walk.preparation()}>
        {(preparation) => (
          <Show
            when={walk.isChecking() && shownIn(preparation())}
            fallback={<AskStep walk={walk} preparation={preparation()} />}
          >
            {(shown) => <CheckStep walk={walk} preparation={preparation()} shown={shown()} />}
          </Show>
        )}
      </Match>
    </Switch>
  );
}
