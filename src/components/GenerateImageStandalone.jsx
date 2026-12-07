import { AuthProvider } from "../hooks/useAuth";
import Wrapper from "../Wrapper";
import AccountSwitcher from "./AccountSwitcher";
import GenerateImage from "./MediaBrowser/GenerateImage";

function GenerateImageStandalone(props) {
  return (
    // `ownerId` keeps auth in step with the host app (a user id or a token, for example): a
    // token stored for a different `ownerId` is not used. An undefined one, while the host is
    // still loading its user, uses whatever token is stored.
    <AuthProvider
      mode={props.mode}
      ownerId={props.ownerId}
      layout="generateImage"
    >
      <Wrapper {...props}>
        <div className="spillover-media-library sml-flex sml-flex-col sml-gap-4">
          <AccountSwitcher />
          <GenerateImage />
        </div>
      </Wrapper>
    </AuthProvider>
  );
}

export default GenerateImageStandalone;
