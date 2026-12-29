import { expect, it } from "vitest";
import { find, open, texts } from "../testing.ts";
import { PathSteps } from "./PathSteps.tsx";
import { Stages } from "./Stages.tsx";

it("says where you are on a path", () => {
  const root = open(() => <PathSteps at="follow" />);
  expect(texts(root, "li")).toEqual(["Ask", "Check", "Follow", "Done"]);
  expect(texts(root, "[aria-current=step]")).toEqual(["Follow"]);
  expect(texts(root, ".past")).toEqual(["Ask", "Check"]);
});

it("gives every stage a word", () => {
  const root = open(() => (
    <Stages
      stages={[
        { title: "Your change is saved", status: { state: "works", word: "Done" } },
        { title: "mailer answers", status: { state: "failed", word: "Stopped here" } },
      ]}
    />
  ));
  expect(texts(root, "li")).toEqual(["Your change is savedDone", "mailer answersStopped here"]);
  expect(find(root, "li svg").getAttribute("aria-hidden")).toBe("true");
});
