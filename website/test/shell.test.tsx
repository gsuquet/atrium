import { expect, it, vi } from "vitest";
import { atrium, find, isAt, press, see, texts } from "./atrium.tsx";

it("opens another page without loading the website again, and names it", async () => {
  const root = atrium().visit("/");
  await see(root, "Home");
  press(root, "Projects");
  await isAt("/projects");
  await vi.waitFor(() => {
    expect(document.activeElement?.tagName).toBe("H1");
    expect(document.title).toBe("Projects, Atrium");
  });
  expect(find(root, "[aria-current=page]").textContent).toBe("Projects");
  history.back();
  await vi.waitFor(() => expect(document.title).toContain("Atrium"));
  await isAt("/");
});

it("shows the platform only to who runs it", async () => {
  const sections = (root: HTMLElement) => texts(root, "nav a");
  const lea = atrium().visit("/");
  await see(lea, "L");
  expect(sections(lea)).not.toContain("Platform");
  const sam = atrium({ person: "sam" }).visit("/");
  await vi.waitFor(() => expect(sections(sam)).toContain("Platform"));
});

it("says so when nothing is at an address", async () => {
  await see(atrium().visit("/nowhere"), "Nothing here");
  await see(atrium().visit("/projects/%E0%A4%A"), "Nothing here");
});

it("says why a person cannot come in", async () => {
  const root = atrium({ person: "nobody" }).visit("/projects");
  await see(root, "nobody has no access yet");
});

it("says so when Atrium does not answer, and tries again when asked", async () => {
  const { visit, connection } = atrium();
  connection.works = false;
  const root = visit("/projects");
  await see(root, "Atrium does not answer");
  connection.works = true;
  press(root, "Try again");
  await vi.waitFor(() => expect(find(root, "h1").textContent).toBe("Projects"));
});

it("keeps what it read when the connection is lost, and says so", async () => {
  const { visit, connection } = atrium();
  const root = visit("/projects");
  await see(root, "Projects", "L");
  await vi.waitFor(() => expect(find(root, ".you").textContent).toBe("L"));
  connection.works = false;
  dispatchEvent(new Event("online"));
  await see(root, "You are offline");
  expect(find(root, "h1").textContent).toBe("Projects");
  connection.works = true;
  dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(root.textContent).not.toContain("You are offline"));
});
