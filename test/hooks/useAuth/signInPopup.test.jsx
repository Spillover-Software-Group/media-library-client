import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  dropZone,
  GenerateImageStandalone,
  postSignInAnswer,
  renderWidget,
  SSO_URL,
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

    expect(screen.getByText("Sign in to open the Media Library.")).toBeTruthy();
    expect(signInButton()).not.toBeNull();
  });
});
