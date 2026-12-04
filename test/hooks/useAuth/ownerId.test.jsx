import { act } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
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

describe("the host's ownerId", () => {
  it("while undefined, uses the stored token", async () => {
    const requests = stubGraphQL();
    storeTokenInBrowser({ ownerId: "owner-1" });

    renderWidget({ ownerId: undefined });
    await settle();

    expect(silentFrame()).toBeNull();
    expect(requests.map((r) => r.authorization)).toEqual([
      "Bearer stored-token",
    ]);
  });

  it("signs in again when it differs from the stored token's owner", async () => {
    const requests = stubGraphQL();
    storeTokenInBrowser({ ownerId: "owner-1" });

    renderWidget({ ownerId: "owner-2" });
    await settle();

    expect(silentFrame()).not.toBeNull();
    expect(dropZone()).toBeNull();
    expect(requests).toEqual([]);
  });

  it("is stored with a token whose sign-in started before the host gave it", async () => {
    stubGraphQL();
    const { setProps } = renderWidget({ ownerId: undefined });
    setProps({ ownerId: "owner-1" });

    await postSignInAnswer(
      silentFrame().contentWindow,
      tokenResponse("new-token"),
    );

    expect(storedToken().ownerId).toBe("owner-1");
    expect(dropZone()).not.toBeNull();
  });

  // The stored token is shared by every tab, so a tab whose host names another user takes it
  // over, and an open library elsewhere signs in again for its own.
  it("signs in again when another tab stores a token for a different user", async () => {
    stubGraphQL();
    storeTokenInBrowser({ ownerId: "owner-1" });
    renderWidget();
    await settle();

    act(() => {
      storeTokenInBrowser({ accessToken: "other-user", ownerId: "owner-2" });
      window.dispatchEvent(
        new StorageEvent("storage", { key: "mediaLibraryTokenData" }),
      );
    });

    expect(dropZone()).toBeNull();
    expect(silentFrame()).not.toBeNull();
  });
});
