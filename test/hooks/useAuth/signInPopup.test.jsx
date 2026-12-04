import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  actAndSettle,
  advanceTime,
  dropZone,
  focusPage,
  GenerateImageStandalone,
  panelText,
  postSignInAnswer,
  renderWidget,
  SSO_URL,
  setPageVisibility,
  signInButton,
  silentFrame,
  standInWindow,
  stubGraphQL,
  tokenResponse,
} from "../../helpers";

// Renders a widget whose silent sign-in found nobody signed in, so it shows the panel.
async function renderSignInPanel(Widget) {
  stubGraphQL();
  renderWidget({}, Widget);
  await postSignInAnswer(silentFrame().contentWindow, {
    error: "login_required",
  });
}

function clickSignIn() {
  const popup = standInWindow();
  // jsdom has no window focus.
  vi.spyOn(popup, "focus").mockImplementation(() => undefined);
  const open = vi.spyOn(window, "open").mockReturnValue(popup);
  fireEvent.click(signInButton());
  return { open, popup };
}

describe("signing in from the panel", () => {
  it("opens the interactive sign-in in a popup", async () => {
    await renderSignInPanel();

    const { open } = clickSignIn();

    expect(open).toHaveBeenCalledTimes(1);
    const [url, name, features] = open.mock.calls[0];
    expect(url).toBe(SSO_URL);
    expect(name).toBe("spillover-media-library-sign-in");
    expect(features).toMatch(/^popup,width=480,height=640,/);
  });

  it("opens the library when the popup posts a token", async () => {
    await renderSignInPanel();
    const { popup } = clickSignIn();

    await postSignInAnswer(popup, tokenResponse("popup-token"));

    expect(dropZone()).not.toBeNull();
    expect(signInButton()).toBeNull();
  });

  it("ignores a token posted by any window but the popup", async () => {
    await renderSignInPanel();
    clickSignIn();

    await postSignInAnswer(standInWindow(), tokenResponse("forged-token"));

    expect(dropZone()).toBeNull();
    expect(signInButton()).not.toBeNull();
  });

  it("keeps the panel when the popup closes without signing in", async () => {
    await renderSignInPanel();
    const { popup } = clickSignIn();

    popup.close();

    expect(signInButton()).not.toBeNull();
    expect(dropZone()).toBeNull();
  });

  it("keeps the panel when the popup posts an error", async () => {
    await renderSignInPanel();
    const { popup } = clickSignIn();

    await postSignInAnswer(popup, { error: "access_denied" });

    expect(signInButton()).not.toBeNull();
  });

  it("shows the panel in place of the image generator too", async () => {
    await renderSignInPanel(GenerateImageStandalone);

    expect(panelText()).not.toBeNull();
    expect(signInButton()).not.toBeNull();
  });
});

// The person signed in to Accounts somewhere else (another tab, another app's "Sign in again")
// while the panel showed, and comes back to this page.
describe("signing in again when the person comes back to the page", () => {
  const answerRetry = (payload) =>
    postSignInAnswer(silentFrame().contentWindow, payload);

  it("opens the library when the window regains focus with Accounts signed in", async () => {
    await renderSignInPanel();

    await focusPage();
    await answerRetry(tokenResponse("signed-in-elsewhere"));

    expect(dropZone()).not.toBeNull();
    expect(signInButton()).toBeNull();
  });

  it("signs in silently again when the page becomes visible", async () => {
    await renderSignInPanel();

    await actAndSettle(() => setPageVisibility("visible"));

    expect(silentFrame().src).toBe(`${SSO_URL}?prompt=none`);
  });

  it("starts no second sign-in on a focus within 15 seconds of the last", async () => {
    vi.useFakeTimers();
    await renderSignInPanel();
    await focusPage();
    await answerRetry({ error: "login_required" });

    await advanceTime(14_999);
    await focusPage();
    expect(silentFrame()).toBeNull();
  });

  it("signs in once the 15 seconds are up after a return inside them", async () => {
    vi.useFakeTimers();
    await renderSignInPanel();
    await focusPage();
    await answerRetry({ error: "login_required" });
    await advanceTime(8_000);

    await focusPage();
    expect(silentFrame()).toBeNull();
    await advanceTime(7_000);
    await answerRetry(tokenResponse("signed-in-in-the-popup"));

    expect(dropZone()).not.toBeNull();
    expect(signInButton()).toBeNull();
  });

  it("starts no sign-in when the page becomes hidden", async () => {
    await renderSignInPanel();

    await actAndSettle(() => setPageVisibility("hidden"));

    expect(silentFrame()).toBeNull();
  });

  it("keeps the panel as it is while the sign-in runs and after it fails", async () => {
    await renderSignInPanel();

    await focusPage();
    expect(silentFrame()).not.toBeNull();
    expect(panelText()).not.toBeNull();
    expect(screen.queryByRole("status")).toBeNull();

    await answerRetry({ error: "login_required" });
    expect(panelText()).not.toBeNull();
    expect(signInButton()).not.toBeNull();
    expect(dropZone()).toBeNull();
  });

  it("starts no sign-in while the popup sign-in is open", async () => {
    await renderSignInPanel();
    clickSignIn();

    await focusPage();

    expect(silentFrame()).toBeNull();
  });

  it("signs in silently again once the popup closes without signing in", async () => {
    await renderSignInPanel();
    const { popup } = clickSignIn();
    popup.close();

    await focusPage();

    expect(silentFrame()).not.toBeNull();
  });
});
