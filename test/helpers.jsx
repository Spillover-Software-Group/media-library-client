import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { expect, vi } from "vitest";

import GenerateImageStandalone from "../src/components/GenerateImageStandalone";
import UploadAreaStandalone from "../src/components/UploadAreaStandalone";
import stubGraphQL, { accountWithFolder } from "./stubGraphQL";

// The development endpoints from `src/config`, as the browser sees them.
const SSO_URL = "http://localhost:3030/sso";
const GRAPHQL_URL = "http://localhost:3030/graphql";

const OWNER_ID = "owner-1";
const DROP_ZONE_TEXT = "Click or drag files here to upload";

const STORAGE_KEY = "mediaLibraryTokenData";
const HOUR = 60 * 60 * 1000;

const tokenEntry = ({
  accessToken,
  expiresInMs = HOUR,
  ownerId = OWNER_ID,
}) => ({
  accessToken,
  expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
  ownerId,
});

// A token as release 1.16 stored it, one entry at the top level, so that shape stays readable.
function storeTokenInBrowser({ accessToken = "stored-token", ...rest } = {}) {
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(tokenEntry({ accessToken, ...rest })),
  );
}

// The tokens as this release stores them, one per owner, newest last.
const storedTokens = () =>
  JSON.parse(window.localStorage.getItem(STORAGE_KEY))?.tokens ?? [];
const storedToken = (ownerId = OWNER_ID) =>
  storedTokens().find((token) => token.ownerId === ownerId);

// What another tab on this release does when it stores a token for its host's user: it replaces
// that user's entry, and the browser tells this tab with a `storage` event.
function storeTokenFromOtherTab(token) {
  const tokens = [
    ...storedTokens().filter((stored) => stored.ownerId !== token.ownerId),
    tokenEntry(token),
  ];
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ tokens }));
  window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
}

const tokenResponse = (accessToken) => ({
  access_token: accessToken,
  token_type: "Bearer",
  expires_in: 3600,
});

// Picks files the way a person does: a click on the drop zone opens the browser's file picker,
// which jsdom does not have, so the input it was opened for is handed the files.
function pickFiles(files) {
  const openPicker = vi
    .spyOn(HTMLInputElement.prototype, "click")
    .mockImplementation(() => undefined);
  fireEvent.click(dropZone());
  const [input] = openPicker.mock.contexts;
  openPicker.mockRestore();
  fireEvent.change(input, { target: { files } });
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

const ACCOUNTS = [
  accountWithFolder("account-1", "folder-1"),
  accountWithFolder("account-2", "folder-2"),
];

const photos = (count) =>
  Array.from(
    { length: count },
    (_, n) => new File(["photo"], `photo-${n}.jpg`, { type: "image/jpeg" }),
  );

// Renders the upload area with its account open, and records each upload the API gets.
// `answerUpload(n)` gives the status the nth one is answered with, or a promise of it.
async function renderUploadArea({ answerUpload = () => 200, ...props } = {}) {
  const uploads = [];
  stubGraphQL([], {
    accounts: ACCOUNTS,
    onUpload: (upload) => {
      uploads.push(upload);
      return answerUpload(uploads.length);
    },
  });
  storeTokenInBrowser();

  const onSelectedAccountChange = vi.fn();
  const openAccount = async (id, show) => {
    const result = show({ defaultAccountId: id, onSelectedAccountChange });
    await waitFor(() =>
      expect(onSelectedAccountChange).toHaveBeenLastCalledWith(id),
    );
    return result;
  };
  const { setProps, unmount } = await openAccount("account-1", (more) =>
    renderWidget({ ...props, ...more }),
  );

  return {
    uploads,
    unmount,
    switchAccount: (id) => openAccount(id, setProps),
  };
}

// Drags files in from the computer and lets them go over the drop zone.
function dropFiles(files, zone = dropZone()) {
  const event = {
    dataTransfer: { types: ["Files"], files, getData: () => "" },
  };
  fireEvent.dragEnter(zone, event);
  fireEvent.dragOver(zone, event);
  fireEvent.drop(zone, event);
}

// Starts to drag a link of the host page, and gets as far as the link itself.
function dragPageLink() {
  const link = document.createElement("a");
  document.body.appendChild(link);
  const event = { dataTransfer: { types: ["text/uri-list"] } };
  fireEvent.dragStart(link, event);
  fireEvent.dragEnter(link, event);
  return link;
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

// A real window to stand in for a popup or another frame: jsdom opens no popups. As a popup does,
// it reads as `closed` once it is closed.
function standInWindow() {
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  return Object.defineProperties(frame.contentWindow, {
    closed: { get: () => !frame.isConnected },
    close: { value: () => frame.remove() },
  });
}

const advanceTime = (ms) => actAndSettle(() => vi.advanceTimersByTime(ms));

// What the browser does when the person switches to this tab (`visible`) or away from it.
function setPageVisibility(state) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
}

// What the browser does when the person comes back to this window from another one.
const focusPage = () =>
  actAndSettle(() => window.dispatchEvent(new Event("focus")));

export {
  actAndSettle,
  advanceTime,
  answerOpenSignIns,
  dragPageLink,
  dropFiles,
  dropZone,
  dropZones,
  focusPage,
  GenerateImageStandalone,
  GRAPHQL_URL,
  panelText,
  photos,
  pickFiles,
  postSignInAnswer,
  renderUploadArea,
  renderWidget,
  SSO_URL,
  setPageVisibility,
  settle,
  signInButton,
  silentFrame,
  silentFrames,
  standInWindow,
  storedToken,
  storedTokens,
  storeTokenFromOtherTab,
  storeTokenInBrowser,
  stubGraphQL,
  tokenResponse,
};
