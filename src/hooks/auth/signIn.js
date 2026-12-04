import { msUntil, readToken, storeToken } from "./tokenStore";

// The library's `/sso` page signs in through Accounts and posts
// `{ type: "SSO_CALLBACK", payload }` to the page that framed or opened it, where `payload` is the
// token response or `{ error }`. With `?prompt=none` it never shows a login form: with nobody
// signed in to Accounts it answers `login_required`.

// A token is renewed this long before it expires.
const RENEW_BEFORE_MS = 2 * 60 * 1000;
// A silent sign-in that has not answered by then counts as failed...
const SILENT_ANSWER_MS = 10 * 1000;
// ...but its answer is still taken until then. The library keeps a started sign-in for 15 minutes.
const SILENT_FRAME_LIFETIME_MS = 2 * 60 * 1000;

// Shared by every tab of the browser, so only one of them signs in at a time and the others use
// the token it stores: each sign-in is an authorize at Accounts, and one is enough.
const LOCK_NAME = "spillover-media-library-sign-in";

const isTokenResponse = (payload) => Boolean(payload?.access_token);

// Calls `onPayload` with the payload of every sign-in message posted by a window `isSource`
// accepts. Returns the function that stops listening.
function listenForSignIn(isSource, onPayload) {
  const listener = (event) => {
    if (!isSource(event.source) || event.data?.type !== "SSO_CALLBACK") return;
    onPayload(event.data.payload ?? {});
  };

  window.addEventListener("message", listener);
  return () => window.removeEventListener("message", listener);
}

// Runs `/sso?prompt=none` in a hidden frame. Resolves with its answer, or with an error once the
// frame's lifetime is over.
function askSilentFrame(sso) {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "Media Library sign-in";
  frame.src = `${sso}?prompt=none`;

  let stopListening;
  let expiry;

  const answer = new Promise((resolve) => {
    stopListening = listenForSignIn(
      (source) => source === frame.contentWindow,
      resolve,
    );
    expiry = setTimeout(
      () => resolve({ error: "no_answer" }),
      SILENT_FRAME_LIFETIME_MS,
    );
  });

  document.body.appendChild(frame);

  return answer.finally(() => {
    clearTimeout(expiry);
    stopListening();
    frame.remove();
  });
}

const failAfter = (ms) =>
  new Promise((resolve) => setTimeout(() => resolve({ error: "timeout" }), ms));

function withSignInLock(task) {
  return navigator.locks ? navigator.locks.request(LOCK_NAME, task) : task();
}

// The token another tab or widget stored while this one waited, when it can be used as it is.
function freshStoredToken(staleToken, ownerId) {
  const stored = readToken(ownerId);

  return (
    stored?.accessToken &&
    stored.accessToken !== staleToken &&
    msUntil(stored.expiresAt) > RENEW_BEFORE_MS
  );
}

async function signInOnce({ sso, staleToken, getOwnerId }) {
  if (freshStoredToken(staleToken, getOwnerId())) return true;

  const answer = askSilentFrame(sso);
  answer.then((payload) => {
    if (isTokenResponse(payload)) storeToken(payload, getOwnerId());
  });

  return isTokenResponse(
    await Promise.race([answer, failAfter(SILENT_ANSWER_MS)]),
  );
}

// One silent sign-in per page and owner at a time: every widget on it waits for the same one.
const pendingSignIns = new Map();

// Signs in without showing anything, and resolves with whether a usable token is now stored. A
// token another tab or widget stored meanwhile is used as it is, unless it is `staleToken`.
function signInSilently({ sso, staleToken, getOwnerId }) {
  const key = JSON.stringify([sso, getOwnerId() ?? null]);

  if (!pendingSignIns.has(key)) {
    const signIn = withSignInLock(() =>
      signInOnce({ sso, staleToken, getOwnerId }),
    )
      .catch(() => false)
      .finally(() => pendingSignIns.delete(key));

    pendingSignIns.set(key, signIn);
  }

  return pendingSignIns.get(key);
}

const POPUP_WIDTH = 480;
const POPUP_HEIGHT = 640;

// Opens the interactive `/sso` in a popup centred on the page. Call it from the click itself, or
// the browser blocks it. Null when the browser blocked it anyway.
function openSignInPopup(sso) {
  const left =
    window.screenX + Math.max(0, (window.outerWidth - POPUP_WIDTH) / 2);
  const top =
    window.screenY + Math.max(0, (window.outerHeight - POPUP_HEIGHT) / 2);

  return window.open(
    sso,
    "spillover-media-library-sign-in",
    `popup,width=${POPUP_WIDTH},height=${POPUP_HEIGHT},left=${left},top=${top}`,
  );
}

export {
  isTokenResponse,
  listenForSignIn,
  openSignInPopup,
  RENEW_BEFORE_MS,
  signInSilently,
};
