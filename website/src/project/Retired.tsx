import { called, type ProjectSeen, type RetiredSeen, type Unsettled } from "@atrium/core";
import { Show } from "solid-js";
import { useAtrium } from "../atrium.ts";
import { Button } from "../components/Button.tsx";
import { Card } from "../components/Card.tsx";
import { hrefs } from "../router.ts";
import { retired } from "../states.ts";
import { isGone } from "../things.ts";
import { by, day } from "../words.ts";

interface Gone extends RetiredSeen {
  name: string;
  what: string;
  may: boolean;
  who: string;
}

export function goneOf(
  project: ProjectSeen,
  part?: { name: string; retired?: RetiredSeen; unsettled?: Unsettled },
): Gone | undefined {
  const { name, owner, may } = project;
  if (project.retired) {
    if (!isGone(project)) return undefined;
    const what = `project:${name}`;
    return { ...project.retired, name, what, may: may === "own", who: called(owner) };
  }
  if (!part?.retired || !isGone(part)) return undefined;
  return {
    ...part.retired,
    name: part.name,
    what: part.name,
    may: may !== "look",
    who: `people who may change ${name}`,
  };
}

export const mayComeBack = ({ comesBack, may }: Gone) => comesBack && may;

export const wayBack = ({ what }: Gone) => hrefs.path({ path: "bring", answers: { what } });

export function howLong({ comesBack, until, may, who }: Gone): string {
  if (!comesBack) return `It was kept until ${day(until)}. It cannot come back.`;
  return may
    ? `You can bring it back until ${day(until)}. After that day, nothing of it is kept.`
    : `Only ${who} can bring it back, until ${day(until)}.`;
}

export function RetiredCard(props: {
  project: ProjectSeen;
  part?: { name: string; retired?: RetiredSeen; unsettled?: Unsettled };
  now?: string;
}) {
  const { me } = useAtrium();
  return (
    <Show when={goneOf(props.project, props.part)}>
      {(gone) => (
        <Card
          title={`${gone().name} is retired`}
          status={retired}
          actions={mayComeBack(gone()) && <Button href={wayBack(gone())}>Bring it back</Button>}
        >
          Retired by {by(gone().by, me().name)}, on {day(gone().on)}.{" "}
          {props.now ?? "Nothing of it runs."} {howLong(gone())}
        </Card>
      )}
    </Show>
  );
}
