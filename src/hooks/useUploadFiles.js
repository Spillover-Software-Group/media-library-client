import { gql } from "@apollo/client";
import { toast } from "react-toastify";

import { currentFolderIdVar } from "../cache";
import config from "../config";
import useHandOverFiles from "./useHandOverFiles";
import useMutationAndRefetch from "./useMutationAndRefetch";
import useOptions from "./useOptions";

const UPLOAD_FILES_MUTATION = gql`
  mutation UploadFiles($folderId: GID!, $files: [Upload!]!) {
    uploadFiles(input: { folderId: $folderId, files: $files }) {
      id
      name
      mimetype
      updatedAt
      url
      thumbnailUrl
      size
      favoritedAt
    }
  }
`;

// The API refuses a request that carries more than 128 files. Well under that, each request also
// ends sooner, and a failure costs less.
const FILES_PER_REQUEST = 50;

function isImage(file) {
  return config.acceptedImageTypes.includes(file.type);
}

function isVideo(file) {
  return config.acceptedVideoTypes.includes(file.type);
}

function isDocument(file) {
  return config.acceptedDocumentTypes.includes(file.type);
}

function isValidFile(file) {
  if (isImage(file) && file.size <= config.maxImageSize) return true;
  if (isVideo(file) && file.size <= config.maxVideoSize) return true;
  if (isDocument(file) && file.size <= config.maxDocumentSize) return true;

  return false;
}

// Turns a loading toast back into an ordinary one, which closes by itself or on a click.
const FINISHED_TOAST = {
  isLoading: false,
  autoClose: null,
  closeOnClick: null,
  closeButton: null,
  draggable: null,
};

function useUploadFiles() {
  const { autoSelect, gatesFiles, isSelectable } = useOptions();
  const handOver = useHandOverFiles();
  const [runUploadFiles] = useMutationAndRefetch(UPLOAD_FILES_MUTATION);

  // Sends the files a request at a time, stopping at the first that fails, and returns the ones the
  // library took.
  const uploadFiles = async (files) => {
    if (!files.every(isValidFile)) {
      toast.error("Invalid files!");
      return [];
    }

    // Read once: the person may open another folder before the last request goes out.
    const folderId = currentFolderIdVar();
    const uploaded = [];
    const toastId = toast.loading("Uploading files...");

    try {
      for (let sent = 0; sent < files.length; sent += FILES_PER_REQUEST) {
        if (sent) {
          toast.update(toastId, {
            render: `Uploading files... ${sent} of ${files.length} done`,
          });
        }

        // biome-ignore lint/performance/noAwaitInLoops: one request at a time, so a failure stops the rest
        const { data } = await runUploadFiles({
          variables: {
            folderId,
            files: files.slice(sent, sent + FILES_PER_REQUEST),
          },
        });
        uploaded.push(...data.uploadFiles);
      }

      toast.update(toastId, {
        ...FINISHED_TOAST,
        type: "success",
        render: "Files uploaded!",
      });
    } catch (e) {
      console.error(e);
      toast.update(toastId, {
        ...FINISHED_TOAST,
        type: "error",
        ...(uploaded.length
          ? {
              render: `Only ${uploaded.length} of ${files.length} files were uploaded. Check the folder before you try the others again.`,
              autoClose: false,
            }
          : { render: "Error uploading files!" }),
      });
    }

    // A host that does not say what it takes never hears why an upload was not selected.
    if (autoSelect && uploaded.length) {
      handOver(gatesFiles ? uploaded : uploaded.filter(isSelectable), {
        capped: true,
      });
    }

    return uploaded;
  };

  return uploadFiles;
}

export default useUploadFiles;
export { isValidFile };
