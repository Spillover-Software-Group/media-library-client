import { useRef } from "react";
import { AuthProvider } from "../hooks/useAuth";
import Wrapper from "../Wrapper";
import AccountSwitcher from "./AccountSwitcher";
import DragDropProvider from "./DragDropProvider";
import UploadArea from "./MediaBrowser/UploadArea";

function UploadAreaStandalone({ handleUploaded, ...props }) {
  const uploadAreaRef = useRef();
  const openFilePicker = () => uploadAreaRef.current?.openFilePicker();

  return (
    // `ownerId` keeps auth in step with the host app (a user id or a token, for example): a
    // token stored for a different `ownerId` is not used. An undefined one, while the host is
    // still loading its user, uses whatever token is stored.
    <AuthProvider mode={props.mode} ownerId={props.ownerId} layout="uploadArea">
      <Wrapper {...props}>
        <div
          onClick={openFilePicker}
          className="spillover-media-library sml-flex sml-h-full sml-w-full"
        >
          <AccountSwitcher />
          <DragDropProvider>
            <UploadArea ref={uploadAreaRef} handleUploaded={handleUploaded}>
              <div className="sml-h-full sml-w-full sml-flex sml-items-center sml-justify-center sml-p-4 sml-border-dashed sml-border-2 sml-border-slate-300 sml-rounded-md sml-text-sm sml-cursor-pointer sml-select-none sml-text-slate-600">
                <p>Click or drag files here to upload</p>
              </div>
            </UploadArea>
          </DragDropProvider>
        </div>
      </Wrapper>
    </AuthProvider>
  );
}

export default UploadAreaStandalone;
