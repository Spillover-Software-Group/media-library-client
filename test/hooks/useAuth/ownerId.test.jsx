import { describe, expect, it } from "vitest";

import {
  actAndSettle,
  dropZone,
  dropZones,
  postSignInAnswer,
  renderWidget,
  settle,
  silentFrame,
  silentFrames,
  storedToken,
  storedTokens,
  storeTokenFromOtherTab,
  storeTokenInBrowser,
  stubGraphQL,
  tokenResponse,
} from "../../helpers";

const sentTokens = (requests) => requests.map((r) => r.authorization);

describe("the host's ownerId", () => {
  it("while undefined, uses the most recent stored token", async () => {
    const requests = stubGraphQL();
    storeTokenFromOtherTab({ accessToken: "older", ownerId: "owner-1" });
    storeTokenFromOtherTab({ accessToken: "newer", ownerId: "owner-2" });

    renderWidget({ ownerId: undefined });
    await settle();

    expect(silentFrame()).toBeNull();
    expect(sentTokens(requests)).toEqual(["Bearer newer"]);
  });

  it("picks the token stored for it among other users' tokens", async () => {
    const requests = stubGraphQL();
    storeTokenFromOtherTab({ accessToken: "mine", ownerId: "owner-1" });
    storeTokenFromOtherTab({ accessToken: "theirs", ownerId: "owner-2" });

    renderWidget({ ownerId: "owner-1" });
    await settle();

    expect(sentTokens(requests)).toEqual(["Bearer mine"]);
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

    expect(storedToken("owner-1").accessToken).toBe("new-token");
    expect(dropZone()).not.toBeNull();
  });

  it("keeps the tokens of five users at most, dropping the oldest", async () => {
    stubGraphQL();
    for (const owner of ["a", "b", "c", "d", "e"]) {
      storeTokenFromOtherTab({ accessToken: owner, ownerId: owner });
    }
    renderWidget({ ownerId: "owner-1" });

    await postSignInAnswer(silentFrame().contentWindow, tokenResponse("mine"));

    expect(storedTokens().map((t) => t.ownerId)).toEqual([
      "b",
      "c",
      "d",
      "e",
      "owner-1",
    ]);
  });
});

// SENALYSIS passes its session token as `ownerId`, and a tab keeps the old one until it reloads,
// so two tabs can name different users at once.
describe("tabs whose hosts name different users", () => {
  // Signs this tab in as owner-b, then lets another tab, as owner-a, store a token twice.
  async function signInBesideOtherTab() {
    stubGraphQL();
    renderWidget({ ownerId: "owner-b" });
    await postSignInAnswer(silentFrame().contentWindow, tokenResponse("b"));
    await actAndSettle(() =>
      storeTokenFromOtherTab({ accessToken: "a-1", ownerId: "owner-a" }),
    );
    await actAndSettle(() =>
      storeTokenFromOtherTab({ accessToken: "a-2", ownerId: "owner-a" }),
    );
  }

  it("do not make each other sign in again", async () => {
    await signInBesideOtherTab();

    expect(silentFrame()).toBeNull();
    expect(dropZone()).not.toBeNull();
  });

  // Answers every sign-in frame that opens, up to `limit`, and resolves with how many it answered.
  async function answerSignIns(limit, answered = 0) {
    const [frame] = silentFrames();
    if (!frame || answered === limit) return answered;
    await postSignInAnswer(
      frame.contentWindow,
      tokenResponse(`token-${answered}`),
    );
    return answerSignIns(limit, answered + 1);
  }

  it("sign in once each when their widgets share a page", async () => {
    stubGraphQL();
    renderWidget({ ownerId: "owner-a" });
    renderWidget({ ownerId: "owner-b" });

    expect(await answerSignIns(6)).toBe(2);
    expect(dropZones()).toHaveLength(2);
  });

  it("keep the other user's token when one signs in", async () => {
    stubGraphQL();
    storeTokenFromOtherTab({ accessToken: "a", ownerId: "owner-a" });
    renderWidget({ ownerId: "owner-b" });

    await postSignInAnswer(silentFrame().contentWindow, tokenResponse("b"));

    expect(storedTokens().map((t) => [t.ownerId, t.accessToken])).toEqual([
      ["owner-a", "a"],
      ["owner-b", "b"],
    ]);
  });
});
