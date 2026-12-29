import type { Me } from "@atrium/core";
import { Show } from "solid-js";
import { Button } from "../components/Button.tsx";
import { hrefs } from "../router.ts";
import { Column, Columns } from "../shell/Page.tsx";
import { count, euros } from "../words.ts";
import "../components/Card.css";

export function FirstVisit(props: { me: Me }) {
  return (
    <Columns>
      <Column>
        <section class="card">
          <h2>Start with a project</h2>
          <p>
            It holds everything about one subject, such as a shop, your home or a blog. You answer a
            few questions, and Atrium finds where it runs.
          </p>
          <div>
            <Button href={hrefs.path({ path: "project" })}>Start a project</Button>
          </div>
        </section>
        <Show when={props.me.limits}>
          {(limits) => (
            <p>
              You can start {count(limits().projects, "project")}, for up to {euros(limits().cost)}{" "}
              a month in all.
            </p>
          )}
        </Show>
      </Column>
    </Columns>
  );
}
