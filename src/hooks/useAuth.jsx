import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import SignInPanel from "../components/SignInPanel";
import { endpointsFor } from "../config";
import { RENEW_BEFORE_MS, signInSilently } from "./auth/signIn";
import {
  msUntil,
  readToken,
  storeToken,
  useStoredToken,
} from "./auth/tokenStore";

// The Accounts app carries its own copy of this sign-in and of `SignInPanel`, in
// `accounts/src/frontend` (`src/components/MediaLibrary/auth.jsx`): a fix here belongs there too.

const authContext = createContext({});

// Provider hook that creates auth object and handles state.
function useProvideAuth({ mode, ownerId }) {
  const { sso } = endpointsFor(mode);
  const stored = useStoredToken(ownerId);

  // `refused` is a token never to use again: one already expired when the widget mounted (timers
  // stop while a computer sleeps), or one the API refused even after a renewal.
  // `signInNeededWith` is the stored token (null for none) that was there when a silent sign-in
  // failed: the panel shows until the stored token changes.
  const [state, setState] = useState(() => ({
    refused: msUntil(stored?.expiresAt) > 0 ? null : stored?.accessToken,
    signInNeededWith: undefined,
  }));

  const ownerIdRef = useRef(ownerId);
  ownerIdRef.current = ownerId;
  // Set in the effect body, not only cleared in its cleanup: React 18's StrictMode unmounts and
  // mounts again once in development, and a ref only ever cleared would stay false.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const token =
    stored?.accessToken && stored.accessToken !== state.refused ? stored : null;
  const accessToken = token?.accessToken;
  const expiresAt = token?.expiresAt;
  const needsSignIn =
    !accessToken && state.signInNeededWith === (stored?.accessToken ?? null);

  const renew = useCallback(
    (staleToken) =>
      signInSilently({ sso, staleToken, getOwnerId: () => ownerIdRef.current }),
    [sso],
  );

  const requireSignIn = useCallback((refusedToken) => {
    if (mounted.current) {
      setState({ refused: refusedToken, signInNeededWith: refusedToken });
    }
  }, []);

  // No usable token: sign in silently, and ask for a sign-in when that fails.
  useEffect(() => {
    if (accessToken || needsSignIn) return;

    renew().then((signedIn) => {
      if (!signedIn && mounted.current) {
        setState((current) => ({
          ...current,
          signInNeededWith: readToken(ownerIdRef.current)?.accessToken ?? null,
        }));
      }
    });
  }, [accessToken, needsSignIn, renew]);

  // Renew shortly before the token expires, only while the page is visible: a hidden tab has no
  // use for a token, and each renewal is a sign-in at Accounts.
  useEffect(() => {
    if (!accessToken) return;

    const renewIfDue = () => {
      if (document.visibilityState !== "visible") return;
      if (msUntil(expiresAt) > RENEW_BEFORE_MS) return;
      renew(accessToken);
    };

    const timer = setTimeout(renewIfDue, msUntil(expiresAt) - RENEW_BEFORE_MS);
    document.addEventListener("visibilitychange", renewIfDue);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", renewIfDue);
    };
  }, [accessToken, expiresAt, renew]);

  // For a request the API refused with `refusedToken`: renews once, and asks for a sign-in when
  // that fails.
  const renewRefused = useCallback(
    async (refusedToken) => {
      if (await renew(refusedToken)) return;

      requireSignIn(refusedToken);
      throw new Error("Media Library sign-in needed");
    },
    [renew, requireSignIn],
  );

  // Signs in silently once more while the panel shows (see `SignInPanel`). The token the panel
  // shows for is stale: one the API refused may still be stored and unexpired.
  const retrySignIn = useCallback(
    () => renew(state.signInNeededWith),
    [renew, state.signInNeededWith],
  );

  const storePopupToken = useCallback(
    (payload) => storeToken(payload, ownerIdRef.current),
    [],
  );

  return {
    accessToken,
    sso,
    needsSignIn,
    // Read when each request is sent, so a renewed token is used without rebuilding anything.
    getAccessToken: () => readToken(ownerIdRef.current)?.accessToken,
    renewRefused,
    requireSignIn,
    retrySignIn,
    storePopupToken,
  };
}

// Renders its children once there is a token for the host's `ownerId`; until then, a spinner
// while it signs in silently and a sign-in panel when that fails. `layout` fits the panel to the
// component it stands in for (see `SignInPanel`).
function AuthProvider({ children, mode, ownerId, layout }) {
  const auth = useProvideAuth({ mode, ownerId });

  if (auth.accessToken) {
    return <authContext.Provider value={auth}>{children}</authContext.Provider>;
  }

  return (
    <SignInPanel
      layout={layout}
      sso={auth.sso}
      signingIn={!auth.needsSignIn}
      onToken={auth.storePopupToken}
      onRetry={auth.retrySignIn}
    />
  );
}

// Hook for child components to get the auth object
// and re-render when it changes.
function useAuth() {
  return useContext(authContext);
}

export default useAuth;

// Only `AuthProvider` needs a named export: every consumer of the hook itself imports the default.
export { AuthProvider };
