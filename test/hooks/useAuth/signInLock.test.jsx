import { afterEach, describe, expect, it, vi } from "vitest";

import {
  actAndSettle,
  advanceTime,
  dropZone,
  dropZones,
  postSignInAnswer,
  renderWidget,
  settle,
  silentFrame,
  silentFrames,
  storedToken,
  storeTokenInBrowser,
  stubGraphQL,
  tokenResponse,
} from "../../helpers";

// The lock every tab of the browser takes before it signs in.
const LOCK_NAME = "spillover-media-library-sign-in";

// `navigator.locks` as browsers have it, for one tab: jsdom has none. Requests for the lock run
// one after another.
function stubLocks() {
  let queue = Promise.resolve();
  const request = (_name, task) => {
    const run = queue.then(() => task());
    queue = run.catch(() => undefined);
    return run;
  };
  Object.defineProperty(navigator, "locks", {
    value: { request },
    configurable: true,
  });
  return { request };
}

// What another tab does when it signs in: holds the lock until its token is stored, which the
// browser announces to this tab with a `storage` event. Resolves once the lock is taken.
function otherTabSigningIn(locks) {
  let finish;
  locks.request(LOCK_NAME, () => new Promise((resolve) => (finish = resolve)));

  return (accessToken) =>
    actAndSettle(() => {
      storeTokenInBrowser({ accessToken });
      window.dispatchEvent(
        new StorageEvent("storage", { key: "mediaLibraryTokenData" }),
      );
      finish();
    });
}

afterEach(() => {
  delete navigator.locks;
});

describe("the first sign-in", () => {
  it("starts one sign-in frame for two widgets mounting together on a page", () => {
    stubGraphQL();

    renderWidget();
    renderWidget();

    expect(silentFrames()).toHaveLength(1);
  });

  it("opens every widget on the page with the token one frame brings", async () => {
    stubGraphQL();
    renderWidget();
    renderWidget();

    await postSignInAnswer(
      silentFrame().contentWindow,
      tokenResponse("shared"),
    );

    expect(dropZones()).toHaveLength(2);
  });

  it("uses the token another tab signed in with while it waited for the lock", async () => {
    stubGraphQL();
    const finishOtherTab = otherTabSigningIn(stubLocks());

    renderWidget();
    await settle();
    expect(silentFrame()).toBeNull();

    await finishOtherTab("from-other-tab");

    expect(silentFrame()).toBeNull();
    expect(dropZone()).not.toBeNull();
  });
});

describe("renewal in more than one tab", () => {
  it("uses the token another tab renewed while it waited for the lock", async () => {
    vi.useFakeTimers();
    stubGraphQL();
    storeTokenInBrowser({ accessToken: "old", expiresInMs: 10 * 60 * 1000 });
    const finishOtherTab = otherTabSigningIn(stubLocks());

    renderWidget();
    await advanceTime(8 * 60 * 1000);
    expect(silentFrame()).toBeNull();

    await finishOtherTab("from-other-tab");

    expect(silentFrame()).toBeNull();
    expect(storedToken().accessToken).toBe("from-other-tab");
  });
});
