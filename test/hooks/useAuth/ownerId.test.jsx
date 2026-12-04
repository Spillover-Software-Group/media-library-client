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
  it("while undefined, keeps and uses the stored token", async () => {
    const requests = stubGraphQL();
    storeTokenInBrowser({ ownerId: "owner-1" });

    renderWidget({ ownerId: undefined });
    await settle();

    expect(silentFrame()).toBeNull();
    expect(requests.map((r) => r.authorization)).toEqual([
      "Bearer stored-token",
    ]);
  });

  it("when it differs from the stored token's, sets that token aside and signs in", async () => {
    const requests = stubGraphQL();
    storeTokenInBrowser({ ownerId: "owner-1" });

    renderWidget({ ownerId: "owner-2" });
    await settle();

    expect(silentFrame()).not.toBeNull();
    expect(dropZone()).toBeNull();
    expect(requests).toEqual([]);
  });

  it("given while a sign-in is running, is stored with the token it brings", async () => {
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
});
