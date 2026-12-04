import { useEffect, useState } from "react";

// The tokens every widget on the page and every tab of this browser share, one per host
// `ownerId`: `{ tokens: [{ accessToken, expiresAt (ISO 8601), ownerId }, …] }`, newest last. One
// entry per owner, so tabs whose hosts name different users (SENALYSIS passes its own session
// token, which a tab keeps until it reloads) never take each other's token and never make each
// other sign in again. A token stored by an earlier release (the entry itself, at the top level)
// is read as a list of one.
const storageKey = "mediaLibraryTokenData";
const MAX_TOKENS = 5;

// Tells the other widgets on this page that a token changed. The browser's own `storage` event
// reaches only the other tabs.
const changeEvent = "spillover-media-library-token";

// Used only when the browser refuses localStorage, so a sign-in still lasts as long as the page.
let unstoredTokens = [];

function readTokens() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(storageKey));
    if (stored?.accessToken) return [stored];
    return Array.isArray(stored?.tokens) ? stored.tokens : [];
  } catch {
    return unstoredTokens;
  }
}

const hasNoOwner = (ownerId) => ownerId === undefined || ownerId === null;

// The token for `ownerId`. A host that has not said who its user is yet (`ownerId` undefined
// while it loads) gets the most recent one.
function tokenFor(tokens, ownerId) {
  if (hasNoOwner(ownerId)) return tokens[tokens.length - 1] ?? null;
  return tokens.find((token) => token.ownerId === ownerId) ?? null;
}

const readToken = (ownerId) => tokenFor(readTokens(), ownerId);

function storeToken({ access_token, expires_in }, ownerId) {
  const token = {
    accessToken: access_token,
    expiresAt: new Date(Date.now() + expires_in * 1000).toISOString(),
    ownerId,
  };
  unstoredTokens = [
    ...readTokens().filter((stored) => stored.ownerId !== ownerId),
    token,
  ].slice(-MAX_TOKENS);

  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ tokens: unstoredTokens }),
    );
  } catch {
    // Kept in `unstoredTokens` for this page instead.
  }

  window.dispatchEvent(new Event(changeEvent));
}

// Milliseconds left before `expiresAt`; NaN, which no comparison passes, for a token without one.
const msUntil = (expiresAt) => Date.parse(expiresAt) - Date.now();

// The stored token for `ownerId`, kept current when another widget or tab stores one.
function useStoredToken(ownerId) {
  const [tokens, setTokens] = useState(readTokens);

  useEffect(() => {
    const reread = (event) => {
      if (
        event.type === changeEvent ||
        event.key === storageKey ||
        event.key === null
      ) {
        setTokens(readTokens());
      }
    };

    window.addEventListener(changeEvent, reread);
    window.addEventListener("storage", reread);

    return () => {
      window.removeEventListener(changeEvent, reread);
      window.removeEventListener("storage", reread);
    };
  }, []);

  return tokenFor(tokens, ownerId);
}

export { msUntil, readToken, storeToken, useStoredToken };
