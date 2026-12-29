import type { Me } from "@atrium/core";
import { Show } from "solid-js";
import { hrefs } from "../router.ts";
import { count, euros } from "../words.ts";
import { Button } from "./Button.tsx";
import "./Card.css";

export function FirstProject(props: { title: string; me: Me }) {
  return (
    <>
      <section class="card">
        <h2>{props.title}</h2>
        <p>
          A project holds everything about one subject, such as a shop, your home or a blog. You
          answer a few questions, and Atrium finds where it runs.
        </p>
        <div>
          <Button href={hrefs.path({ path: "project" })}>Start a project</Button>
        </div>
      </section>
      <Show when={props.me.limits}>
        {(limits) => (
          <p>
            You can start {count(limits().projects, "project")}, for up to {euros(limits().cost)} a
            month in all.
            {props.me.cost ? ` You use ${euros(props.me.cost)} of it already.` : ""}
          </p>
        )}
      </Show>
    </>
  );
}
