import { Match, Show, Switch } from "solid-js";
import { NotThere } from "../api.ts";
import { Skeleton } from "../components/Message.tsx";
import { AskStep } from "../path/AskStep.tsx";
import { CheckStep } from "../path/CheckStep.tsx";
import { createWalk, shownIn } from "../path/walk.ts";
import type { PageProps } from "../routes.ts";
import { NothingHere, Problem } from "../shell/Problem.tsx";
import "../path/Path.css";

export function Path(props: PageProps) {
  const walk = createWalk(() => props.params.path ?? "");
  return (
    <Switch fallback={<Skeleton />}>
      <Match when={walk.problem() instanceof NotThere}>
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
      <Match when={walk.problem()}>
        {(problem) => <Problem error={problem()} onRetry={walk.readNow} />}
      </Match>
    </Switch>
  );
}
