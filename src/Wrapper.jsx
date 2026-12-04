import { ApolloClient, ApolloLink, Observable } from "@apollo/client/core";
import { setContext } from "@apollo/client/link/context";
import { ApolloProvider } from "@apollo/client/react";
import createUploadLink from "apollo-upload-client/createUploadLink.mjs";
import { useMemo, useRef } from "react";
import { ToastContainer } from "react-toastify";

// Ahead of the app stylesheet on purpose: both end up in one bundled `style.css`
// in source order, and the app rules have to be able to override the toast ones.
// Biome will not sort across a bare import, so keeping the two adjacent pins the
// cascade instead of leaving it to whichever module happened to load first.
import "react-toastify/dist/ReactToastify.min.css";
import "./css/style.css";

import cache from "./cache";
import { endpointsFor } from "./config";
import { AccountsProvider } from "./hooks/useAccounts.jsx";
import useAuth from "./hooks/useAuth";
import { OptionsProvider } from "./hooks/useOptions";

// On a 401, renews the token once and sends the operation again; a second 401 asks for a sign-in.
// `auth` is a ref, so the link always reaches the provider's current functions.
const renewOnRefusalLink = (auth) =>
  new ApolloLink(
    (operation, forward) =>
      new Observable((observer) => {
        let subscription;
        let closed = false;

        const send = (isRetry) => {
          subscription = forward(operation).subscribe({
            next: (result) => observer.next(result),
            complete: () => observer.complete(),
            error: (error) => {
              if (error?.statusCode !== 401) {
                console.error(error);
                observer.error(error);
                return;
              }

              const { accessToken } = operation.getContext();

              if (isRetry) {
                auth.current.requireSignIn(accessToken);
                observer.error(error);
                return;
              }

              auth.current.renewRefused(accessToken).then(
                () => !closed && send(true),
                (renewError) => observer.error(renewError),
              );
            },
          });
        };

        send(false);

        return () => {
          closed = true;
          subscription.unsubscribe();
        };
      }),
  );

function setupClient({ mode, auth }) {
  // This replaces `createHttpLink` to allow multipart (file upload) requests.
  const httpLink = createUploadLink({ uri: endpointsFor(mode).graphql });

  // The token is read as each request goes out, and kept in the operation's context so a 401 can
  // say which token was refused.
  const authLink = setContext((_, { headers }) => {
    const accessToken = auth.current.getAccessToken();

    return {
      accessToken,
      headers: {
        ...headers,
        authorization: accessToken ? `Bearer ${accessToken}` : "",
      },
    };
  });

  return new ApolloClient({
    link: ApolloLink.from([renewOnRefusalLink(auth), authLink, httpLink]),
    cache,
  });
}

function Wrapper({
  children,
  handleSelected,
  mode,
  onSelectedAccountChange,
  defaultAccountId,
  spilloverBusinessId,
  senalysisBusinessId,
  selectableFileTypes,
  selectableMedia,
  maxSelectableSize,
  maxSelectableFiles,
  autoSelect,
  selectOnSingleClick,
  showAccountSelector,
  isFullPage,
  icons = {},
}) {
  const auth = useRef();
  auth.current = useAuth();

  const client = useMemo(() => setupClient({ mode, auth }), [mode]);

  const options = {
    handleSelected,
    onSelectedAccountChange,
    defaultAccountId,
    spilloverBusinessId,
    senalysisBusinessId,
    selectableFileTypes,
    selectableMedia,
    maxSelectableSize,
    maxSelectableFiles,
    icons,
    autoSelect,
    selectOnSingleClick,
    mode,
    isFullPage,
    showAccountSelector: showAccountSelector ?? true,
  };

  return (
    <OptionsProvider options={options}>
      <ApolloProvider client={client}>
        <AccountsProvider>{children}</AccountsProvider>
        <ToastContainer position="bottom-right" autoClose={2500} />
      </ApolloProvider>
    </OptionsProvider>
  );
}

export default Wrapper;
