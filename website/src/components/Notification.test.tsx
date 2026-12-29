import { expect, it, vi } from "vitest";
import { find, open, press, pressable } from "../testing.ts";
import { Notification } from "./Notification.tsx";

it("has one button that solves it, and keeps the rest under More", () => {
  const remind = vi.fn();
  const root = open(() => (
    <Notification
      title="external-secrets has failed on kind-loc-02"
      detail="Nobody can add a secret at home."
      status={{ state: "failed", word: "Since 23 December" }}
      aboutThePlatform
      action={{ label: "Find out why", href: "/why/external-secrets" }}
      more={[{ label: "Remind me tomorrow", icon: "clock", onPress: remind }]}
    />
  ));
  expect(find(root, "h3").textContent).toBe("external-secrets has failed on kind-loc-02");
  expect(root.textContent).toContain("Platform");
  expect(root.textContent).not.toContain("Remind me tomorrow");
  expect(pressable(root, "More").getAttribute("aria-expanded")).toBe("false");
  press(root, "More");
  expect(pressable(root, "More").getAttribute("aria-expanded")).toBe("true");
  press(root, "Remind me tomorrow");
  expect(remind).toHaveBeenCalledOnce();
});
