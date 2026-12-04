import GenerateImageStandalone from "./components/GenerateImageStandalone";
import MediaLibraryContainer from "./components/MediaLibraryContainer";
import UploadAreaStandalone from "./components/UploadAreaStandalone";
import { AuthProvider } from "./hooks/useAuth";
import Wrapper from "./Wrapper";

function MediaLibrary(props) {
  return (
    // `ownerId` keeps auth in step with the host app (a user id or a token, for example): a
    // token stored for a different `ownerId` is not used. An undefined one, while the host is
    // still loading its user, uses whatever token is stored.
    <AuthProvider mode={props.mode} ownerId={props.ownerId}>
      <Wrapper {...props}>
        <MediaLibraryContainer />
      </Wrapper>
    </AuthProvider>
  );
}

export default MediaLibrary;
export { GenerateImageStandalone, UploadAreaStandalone };
