import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  dropZone,
  focusPage,
  GRAPHQL_URL,
  postSignInAnswer,
  renderWidget,
  settle,
  signInButton,
  silentFrame,
  storeTokenInBrowser,
  stubGraphQL,
  tokenResponse,
} from "./helpers";

// Renders with a stored token and lets the first request reach the API.
async function renderWithStoredToken(statuses) {
  const requests = stubGraphQL(statuses);
  storeTokenInBrowser({ accessToken: "old" });
  renderWidget();
  await settle();
  return requests;
}

const sentTokens = (requests) => requests.map((r) => r.authorization);

describe("requests to the library API", () => {
  it("send the stored token to the library's API", async () => {
    const requests = await renderWithStoredToken();

    expect(requests).toEqual([
      { url: GRAPHQL_URL, authorization: "Bearer old" },
    ]);
  });

  it("are sent once more, with a renewed token, after a 401", async () => {
    const requests = await renderWithStoredToken([401]);

    await postSignInAnswer(
      silentFrame().contentWindow,
      tokenResponse("renewed"),
    );

    await waitFor(() => expect(requests).toHaveLength(2));
    expect(sentTokens(requests)).toEqual(["Bearer old", "Bearer renewed"]);
    expect(dropZone()).not.toBeNull();
  });

  it("ask for a sign-in when the retried request is refused too", async () => {
    const requests = await renderWithStoredToken([401, 401]);

    await postSignInAnswer(
      silentFrame().contentWindow,
      tokenResponse("renewed"),
    );

    await waitFor(() => expect(signInButton()).not.toBeNull());
    expect(sentTokens(requests)).toEqual(["Bearer old", "Bearer renewed"]);
    expect(dropZone()).toBeNull();
  });

  it("ask for a sign-in when the renewal after a refusal fails", async () => {
    const requests = await renderWithStoredToken([401]);

    await postSignInAnswer(silentFrame().contentWindow, {
      error: "login_required",
    });

    expect(requests).toHaveLength(1);
    expect(signInButton()).not.toBeNull();
  });

  it("are sent with a new token when the person comes back signed in after a refusal", async () => {
    const requests = await renderWithStoredToken([401]);
    await postSignInAnswer(silentFrame().contentWindow, {
      error: "login_required",
    });

    await focusPage();
    await postSignInAnswer(silentFrame().contentWindow, tokenResponse("new"));

    await waitFor(() => expect(dropZone()).not.toBeNull());
    expect(sentTokens(requests)).toEqual(["Bearer old", "Bearer new"]);
  });
});
