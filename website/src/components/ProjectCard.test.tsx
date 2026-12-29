import { expect, it } from "vitest";
import { find, open, texts } from "../testing.ts";
import { ProjectCard } from "./ProjectCard.tsx";

it("opens the project, and says what is wrong first", () => {
  const root = open(() => (
    <ProjectCard
      name="shop"
      href="/projects/shop"
      icon="store"
      detail="orders, since 2.8.1 went live."
      status={{ state: "slow", word: "Slow" }}
      numbers={[
        { icon: "eye", value: "8,240", detail: "visits yesterday" },
        {
          icon: "wallet",
          value: "€22",
          detail: "of €25 a month",
          percentUsed: 88,
          nearLimit: true,
        },
        { icon: "google-cloud", value: "Google Cloud", detail: "Public" },
      ]}
    />
  ));
  expect(find(root, "h2 a").getAttribute("href")).toBe("/projects/shop");
  expect(find(root, "article").textContent).toContain("Slow");
  expect(texts(root, "li")).toEqual([
    "8,240visits yesterday",
    "€22of €25 a month",
    "Google CloudPublic",
  ]);
  expect(find(root, ".bar span").style.width).toBe("88%");
});
