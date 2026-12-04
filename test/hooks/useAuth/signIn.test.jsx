import { waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  advanceTime,
  dropZone,
  panelText,
  postSignInAnswer,
  renderWidget,
  SSO_URL,
  signInButton,
  silentFrame,
  stubGraphQL,
  tokenResponse,
} from "../../helpers";

describe("signing in with no stored token", () => {
  it("signs in silently in a hidden frame", () => {
    stubGraphQL();
    renderWidget();

    expect(silentFrame().src).toBe(`${SSO_URL}?prompt=none`);
    expect(silentFrame().hidden).toBe(true);
  });

  it("opens the library when the silent sign-in answers with a token", async () => {
    const requests = stubGraphQL();
    renderWidget();

    await postSignInAnswer(
      silentFrame().contentWindow,
      tokenResponse("new-token"),
    );

    await waitFor(() => expect(dropZone()).not.toBeNull());
    expect(requests.map((r) => r.authorization)).toEqual(["Bearer new-token"]);
    expect(signInButton()).toBeNull();
  });

  it("shows the sign-in panel when nobody is signed in to Accounts", async () => {
    stubGraphQL();
    renderWidget();

    await postSignInAnswer(silentFrame().contentWindow, {
      error: "login_required",
    });

    expect(panelText()).not.toBeNull();
    expect(signInButton()).not.toBeNull();
    expect(dropZone()).toBeNull();
  });

  it("renders Sign in as a plain button, never a submit button", async () => {
    stubGraphQL();
    renderWidget();

    await postSignInAnswer(silentFrame().contentWindow, {
      error: "login_required",
    });

    expect(signInButton().type).toBe("button");
  });

  it("shows the sign-in panel when the silent sign-in has not answered in 10 seconds", async () => {
    vi.useFakeTimers();
    stubGraphQL();
    renderWidget();

    await advanceTime(9999);
    expect(signInButton()).toBeNull();

    await advanceTime(1);
    expect(signInButton()).not.toBeNull();
  });

  it("opens the library when the silent sign-in answers after the 10 seconds", async () => {
    vi.useFakeTimers();
    stubGraphQL();
    renderWidget();
    await advanceTime(10_000);

    await postSignInAnswer(
      silentFrame().contentWindow,
      tokenResponse("late-token"),
    );

    expect(dropZone()).not.toBeNull();
    expect(signInButton()).toBeNull();
  });
});
