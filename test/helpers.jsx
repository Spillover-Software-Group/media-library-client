import { act, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import GenerateImageStandalone from "../src/components/GenerateImageStandalone";
import UploadAreaStandalone from "../src/components/UploadAreaStandalone";

// The development endpoints from `src/config`, as the browser sees them.
const SSO_URL = "http://localhost:3030/sso";
const GRAPHQL_URL = "http://localhost:3030/graphql";

const OWNER_ID = "owner-1";
const DROP_ZONE_TEXT = "Click or drag files here to upload";

// A token as earlier releases stored it, so the stored format stays readable.
function storeTokenInBrowser({
  accessToken = "stored-token",
  expiresInMs = 60 * 60 * 1000,
  ownerId = OWNER_ID,
} = {}) {
  window.localStorage.setItem(
    "mediaLibraryTokenData",
    JSON.stringify({
      accessToken,
      expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
      ownerId,
    }),
  );
}

const storedToken = () =>
  JSON.parse(window.localStorage.getItem("mediaLibraryTokenData"));

const tokenResponse = (accessToken) => ({
  access_token: accessToken,
  token_type: "Bearer",
  expires_in: 3600,
});

const currentUser = {
  currentUser: { __typename: "User", id: "user-1", role: "user", accounts: [] },
};

// Answers every GraphQL request with `statuses[n]` (200 past the end of the list) and records
// what each one carried.
function stubGraphQL(statuses = []) {
  const requests = [];

  vi.stubGlobal(
    "fetch",
    vi.fn((url, init) => {
      const status = statuses[requests.length] ?? 200;
      requests.push({
        url,
        authorization: new Headers(init.headers).get("authorization"),
      });
      const body =
        status === 200 ? { data: currentUser } : { error: "unauthorized" };

      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      );
    }),
  );

  return requests;
}

// Renders a widget the way a host does. The drop zone is the lightest of the exports; the
// default export is left out because its file browser warns on import. `setProps` renders it
// again with other props, as a host does.
function renderWidget(props = {}, Widget = UploadAreaStandalone) {
  const element = (more) => (
    <Widget mode="development" ownerId={OWNER_ID} {...props} {...more} />
  );
  const result = render(element());
  return { ...result, setProps: (more) => result.rerender(element(more)) };
}

const SILENT_FRAME_TITLE = "Media Library sign-in";
const silentFrame = () => screen.queryByTitle(SILENT_FRAME_TITLE);
const silentFrames = () => screen.queryAllByTitle(SILENT_FRAME_TITLE);
const signInButton = () => screen.queryByRole("button", { name: "Sign in" });
const dropZone = () => screen.queryByText(DROP_ZONE_TEXT);
const dropZones = () => screen.queryAllByText(DROP_ZONE_TEXT);
const panelText = () =>
  screen.queryByText("Sign in to open the Media Library.");

// Runs `change` inside `act`, then lets the promise chains it starts run to their end.
async function actAndSettle(change) {
  await act(async () => {
    change();
    await Promise.resolve();
  });
}

// Lets pending promise chains (a fetch answering, say) run to their end.
const settle = () => actAndSettle(() => undefined);

const postAnswer = (source, payload) =>
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: "SSO_CALLBACK", payload },
      source,
    }),
  );

// Posts what the library's `/sso` callback page posts, from `source`.
const postSignInAnswer = (source, payload) =>
  actAndSettle(() => postAnswer(source, payload));

const answerOpenSignIns = () =>
  actAndSettle(() => {
    for (const frame of silentFrames()) {
      postAnswer(frame.contentWindow, { error: "login_required" });
    }
  });

// A real window to stand in for a popup or another frame: jsdom opens no popups.
function standInWindow() {
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  return frame.contentWindow;
}

const advanceTime = (ms) => actAndSettle(() => vi.advanceTimersByTime(ms));

export {
  actAndSettle,
  advanceTime,
  answerOpenSignIns,
  dropZone,
  dropZones,
  GenerateImageStandalone,
  GRAPHQL_URL,
  panelText,
  postSignInAnswer,
  renderWidget,
  SSO_URL,
  settle,
  signInButton,
  silentFrame,
  silentFrames,
  standInWindow,
  storedToken,
  storeTokenInBrowser,
  stubGraphQL,
  tokenResponse,
};
