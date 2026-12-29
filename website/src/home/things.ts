import type { FaultSeen, Notice } from "@atrium/core";
import type { Status } from "../components/StatusMark.tsx";
import { hrefs } from "../router.ts";

export interface Thing {
  title: string;
  text: string;
  status: Status;
  links: { label: string; href: string }[];
}

function linksOf({ button, way, run }: Notice): Thing["links"] {
  const change = run === undefined ? [] : [hrefs.change(run)];
  if (!way) return change.map((href) => ({ label: button, href }));
  return [
    { label: button, href: hrefs.path(way) },
    ...change.map((href) => ({ label: "Find out why", href })),
  ];
}

const ofNotice = (notice: Notice): Thing => ({
  title: notice.title,
  text: notice.text,
  status: { state: "failed", word: "Stopped" },
  links: linksOf(notice),
});

const ofFault = ({ path, text, project }: FaultSeen): Thing => ({
  title: project === undefined ? "A file has a mistake" : `A file of ${project} has a mistake`,
  text: `${path}: ${text}. Correct it in Git.`,
  status: { state: "slow", word: "Mistake" },
  links: [],
});

export const thingsToLookAt = (
  notices: readonly Notice[],
  faults: readonly FaultSeen[],
): Thing[] => [
  ...notices.filter(({ level }) => level === "needs-you").map(ofNotice),
  ...faults.map(ofFault),
];
