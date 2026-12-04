import { useEffect, useState } from "react";

// The token every widget on the page and every tab of this browser shares:
// `{ accessToken, expiresAt (ISO 8601), ownerId }`. Tokens stored by earlier releases keep working.
const storageKey = "mediaLibraryTokenData";

// Tells the other widgets on this page that the token changed. The browser's own `storage` event
// reaches only the other tabs.
const changeEvent = "spillover-media-library-token";

// Used only when the browser refuses localStorage, so a sign-in still lasts as long as the page.
let unstoredToken = null;

function readToken() {
  try {
    return JSON.parse(window.localStorage.getItem(storageKey));
  } catch {
    return unstoredToken;
  }
}

function storeToken({ access_token, expires_in }, ownerId) {
  unstoredToken = {
    accessToken: access_token,
    expiresAt: new Date(Date.now() + expires_in * 1000).toISOString(),
    ownerId,
  };

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(unstoredToken));
  } catch {
    // Kept in `unstoredToken` for this page instead.
  }

  window.dispatchEvent(new Event(changeEvent));
}

// Milliseconds left before `expiresAt`; NaN, which no comparison passes, for a token without one.
const msUntil = (expiresAt) => Date.parse(expiresAt) - Date.now();

// A host that has not said who its user is yet (`ownerId` undefined while it loads) can use any
// stored token; a host that has said can use only the token stored for that user.
const isOwnedBy = (token, ownerId) =>
  ownerId === undefined || ownerId === null || token.ownerId === ownerId;

// The stored token, kept current when another widget or tab stores a new one.
function useStoredToken() {
  const [token, setToken] = useState(readToken);

  useEffect(() => {
    const reread = (event) => {
      if (
        event.type === changeEvent ||
        event.key === storageKey ||
        event.key === null
      ) {
        setToken(readToken());
      }
    };

    window.addEventListener(changeEvent, reread);
    window.addEventListener("storage", reread);

    return () => {
      window.removeEventListener(changeEvent, reread);
      window.removeEventListener("storage", reread);
    };
  }, []);

  return token;
}

export { isOwnedBy, msUntil, readToken, storeToken, useStoredToken };
