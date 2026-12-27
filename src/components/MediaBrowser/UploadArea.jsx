import { forwardRef, useImperativeHandle, useRef } from "react";
import { useDrop } from "react-dnd";
import { NativeTypes } from "react-dnd-html5-backend";

import config from "../../config";
import useUploadFiles, { isValidFile } from "../../hooks/useUploadFiles";

function UploadArea({ children, handleUploaded }, ref) {
  const inputRef = useRef();

  useImperativeHandle(ref, () => ({
    openFilePicker: () => inputRef.current.click(),
  }));

  const uploadFiles = useUploadFiles();

  const upload = async (files) => {
    const uploaded = await uploadFiles(files);
    if (uploaded.length) handleUploaded?.(uploaded);
  };

  const onChange = (e) => {
    const { files } = e.target;
    if (files) upload(Array.from(files));
  };

  const [, uploadDropZoneRef] = useDrop({
    accept: [NativeTypes.FILE],

    drop({ files }) {
      upload(files);
    },

    canDrop({ files }) {
      return files.every(isValidFile);
    },
  });

  return (
    <div ref={uploadDropZoneRef} className="sml-h-full sml-w-full">
      {children}

      <input
        ref={inputRef}
        type="file"
        style={{ display: "none" }}
        accept={config.acceptedFileTypes.join()}
        onChange={onChange}
        multiple
      />
    </div>
  );
}

export default forwardRef(UploadArea);
