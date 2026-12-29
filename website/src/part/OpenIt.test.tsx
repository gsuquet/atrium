import { expect, it } from "vitest";
import { open, texts } from "../testing.ts";
import { OpenIt } from "./OpenIt.tsx";

it("opens an address, and nothing that only looks like one", () => {
  const links = (address: string) =>
    texts(
      open(() => <OpenIt address={address} />),
      "a",
    );
  expect(links("blog.example.com")).toEqual(["Open it"]);
  expect(links("blog.example.com@example.net")).toEqual([]);
  expect(links("example.net\\.blog.example.com")).toEqual([]);
  expect(links("example.net/blog.example.com")).toEqual([]);
});
