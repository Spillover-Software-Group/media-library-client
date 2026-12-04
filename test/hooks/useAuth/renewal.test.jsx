import { describe, expect, it, vi } from "vitest";

import {
  actAndSettle,
  advanceTime,
  dropZone,
  postSignInAnswer,
  renderWidget,
  settle,
  silentFrame,
  storedToken,
  storeTokenInBrowser,
  stubGraphQL,
  tokenResponse,
} from "../../helpers";

const MINUTE = 60 * 1000;

function setPageVisibility(state) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
}

// A stored token with 10 minutes left, so its renewal is due in 8.
async function renderWithTokenExpiringSoon() {
  vi.useFakeTimers();
  stubGraphQL();
  storeTokenInBrowser({ expiresInMs: 10 * MINUTE });
  renderWidget();
  await advanceTime(0);
}

describe("an expired stored token", () => {
  it("is not used", async () => {
    const requests = stubGraphQL();
    storeTokenInBrowser({ expiresInMs: -1000 });

    renderWidget();
    await settle();

    expect(silentFrame()).not.toBeNull();
    expect(dropZone()).toBeNull();
    expect(requests).toEqual([]);
  });
});

describe("renewal before expiry", () => {
  it("renews silently 2 minutes before the token expires", async () => {
    await renderWithTokenExpiringSoon();

    await advanceTime(8 * MINUTE - 1);
    expect(silentFrame()).toBeNull();

    await advanceTime(1);
    expect(silentFrame()).not.toBeNull();
  });

  it("keeps the library open while it renews", async () => {
    await renderWithTokenExpiringSoon();
    const zone = dropZone();
    await advanceTime(8 * MINUTE);

    await postSignInAnswer(
      silentFrame().contentWindow,
      tokenResponse("renewed"),
    );

    expect(zone.isConnected).toBe(true);
  });

  it("stores the renewed token", async () => {
    await renderWithTokenExpiringSoon();
    await advanceTime(8 * MINUTE);

    await postSignInAnswer(
      silentFrame().contentWindow,
      tokenResponse("renewed"),
    );

    expect(storedToken().accessToken).toBe("renewed");
  });

  it("does not renew while the page is hidden", async () => {
    await renderWithTokenExpiringSoon();
    setPageVisibility("hidden");

    await advanceTime(9 * MINUTE);

    expect(silentFrame()).toBeNull();
  });

  it("renews when a hidden page whose renewal is due becomes visible", async () => {
    await renderWithTokenExpiringSoon();
    setPageVisibility("hidden");
    await advanceTime(9 * MINUTE);

    await actAndSettle(() => setPageVisibility("visible"));

    expect(silentFrame()).not.toBeNull();
  });
});
