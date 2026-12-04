import { afterEach, describe, expect, it, vi } from "vitest";

import {
  actAndSettle,
  advanceTime,
  renderWidget,
  silentFrame,
  storedToken,
  storeTokenInBrowser,
  stubGraphQL,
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

afterEach(() => {
  delete navigator.locks;
});

describe("renewal in more than one tab", () => {
  it("uses the token another tab renewed while it waited for the lock", async () => {
    vi.useFakeTimers();
    stubGraphQL();
    const locks = stubLocks();
    storeTokenInBrowser({ accessToken: "old", expiresInMs: 10 * 60 * 1000 });

    // Another tab holds the lock, renewing.
    let finishOtherTab;
    locks.request(
      LOCK_NAME,
      () => new Promise((resolve) => (finishOtherTab = resolve)),
    );

    renderWidget();
    await advanceTime(8 * 60 * 1000);
    expect(silentFrame()).toBeNull();

    await actAndSettle(() => {
      storeTokenInBrowser({ accessToken: "from-other-tab" });
      window.dispatchEvent(
        new StorageEvent("storage", { key: "mediaLibraryTokenData" }),
      );
      finishOtherTab();
    });

    expect(silentFrame()).toBeNull();
    expect(storedToken().accessToken).toBe("from-other-tab");
  });
});
