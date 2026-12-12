// One line per shared rule this package loads, each under a suppression. If a rule stops
// loading, or its override stops covering this folder, the suppression goes unused and
// `biome check --error-on-warnings` fails.
import { screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

// biome-ignore lint/plugin/no-raised-timeout: canary
vi.setConfig({ testTimeout: 1 });
// biome-ignore lint/plugin/no-self-advancing-clock: canary
vi.useFakeTimers({ shouldAdvanceTime: true });
// biome-ignore lint/plugin/no-bare-fake-timers: canary
vi.useFakeTimers();
// biome-ignore lint/plugin/no-mock-delay: canary
vi.fn(() => ({ delay: 1 }));
// biome-ignore lint/plugin/no-env-write: canary
process.env.CANARY = "1";

beforeEach(() => {
  // biome-ignore lint/plugin/no-console-silence-outside-test: canary
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

it("holds the lines that must sit in a test", async () => {
  // biome-ignore lint/plugin/focus-in-wait-for: canary
  expect(document.body).toHaveFocus();
  // biome-ignore lint/plugin/no-not-to-throw: canary
  expect(() => undefined).not.toThrow();
  // biome-ignore lint/plugin/no-get-by-to-be-defined: canary
  expect(screen.getByRole("main")).toBeDefined();
  // biome-ignore lint/plugin/no-query-selector: canary
  document.querySelector("main");
  // biome-ignore lint/plugin/no-class-assertion: canary
  expect(document.body).toHaveClass("canary");
  // biome-ignore lint/plugin/no-sleep: canary
  await new Promise((resolve) => setTimeout(resolve, 1));
  // biome-ignore lint/plugin/no-unawaited-find: canary
  screen.findByRole("main");
});
