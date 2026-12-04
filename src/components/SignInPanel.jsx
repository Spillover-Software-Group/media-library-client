import { useEffect, useRef } from "react";

import {
  isTokenResponse,
  listenForSignIn,
  openSignInPopup,
} from "../hooks/auth/signIn";
import PrimaryButton from "./PrimaryButton";

// What the panel stands in for. The text and the button sit side by side where there is room and
// stack where there is not, so the one panel fits a wide drop zone and a narrow column alike.
const frameClasses = {
  // `MediaLibrary`: fills the host's container, with a floor for a container with no height.
  library: "sml-h-full sml-min-h-[12rem] sml-content-center",
  // `UploadAreaStandalone`: keeps the dashed outline of the drop zone it replaces.
  uploadArea:
    "sml-h-full sml-content-center sml-rounded-md sml-border-2 sml-border-slate-300 sml-border-dashed",
  // `GenerateImageStandalone`: one row in the host's column.
  generateImage: "sml-py-6",
};

// Shown by `AuthProvider` in place of a component until there is a token: a spinner while it
// signs in silently, then "Sign in", which opens the sign-in in a popup.
function SignInPanel({ layout = "library", sso, signingIn, onToken }) {
  const popupRef = useRef(null);

  // Only the latest popup is listened to. A popup closed without signing in leaves the panel as
  // it is, ready for another try.
  useEffect(
    () =>
      listenForSignIn(
        (source) => source !== null && source === popupRef.current,
        (payload) => {
          if (isTokenResponse(payload)) onToken(payload);
        },
      ),
    [onToken],
  );

  const openSignIn = () => {
    popupRef.current = openSignInPopup(sso);
    popupRef.current?.focus();
  };

  return (
    <div
      className={`spillover-media-library sml-flex sml-w-full sml-flex-wrap sml-items-center sml-justify-center sml-gap-x-4 sml-gap-y-2 sml-p-4 sml-text-center ${frameClasses[layout]}`}
    >
      {signingIn ? (
        <span
          role="status"
          aria-label="Signing in"
          className="sml-block sml-h-6 sml-w-6 sml-animate-spin sml-rounded-full sml-border-2 sml-border-slate-300 sml-border-t-spillover-color11 sml-border-solid"
        />
      ) : (
        <>
          <p className="sml-m-0 sml-text-slate-600 sml-text-sm">
            Sign in to open the Media Library.
          </p>
          <PrimaryButton type="button" onClick={openSignIn}>
            Sign in
          </PrimaryButton>
        </>
      )}
    </div>
  );
}

export default SignInPanel;
