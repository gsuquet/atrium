import type { FaultSeen, Notice, Run } from "@atrium/core";
import type { Status } from "../components/StatusMark.tsx";
import { hrefs } from "../router.ts";
import { isStopped, mistake, type Stopped } from "../states.ts";
import { sentence } from "../words.ts";

export interface Thing {
  title: string;
  text: string;
  status: Status;
  href?: string;
  run?: Stopped;
}

function ofNotice(notice: Notice, changes: readonly Run[]): Thing {
  const run = changes.filter(isStopped).find(({ id }) => id === notice.run);
  return {
    title: notice.title,
    text: notice.text,
    status: { state: "failed", word: "Stopped" },
    ...(notice.run === undefined ? {} : { href: hrefs.change(notice.run) }),
    ...(run ? { run } : {}),
  };
}

const ofFault = ({ path, text, project }: FaultSeen): Thing => ({
  title: project === undefined ? "A file has a mistake" : `A file of ${project} has a mistake`,
  text: `${path}: ${sentence(text)} Correct it in Git.`,
  status: mistake,
});

export const thingsToLookAt = (
  notices: readonly Notice[],
  faults: readonly FaultSeen[],
  changes: readonly Run[],
): Thing[] => [
  ...notices
    .filter(({ level }) => level === "needs-you")
    .map((notice) => ofNotice(notice, changes)),
  ...faults.map(ofFault),
];
