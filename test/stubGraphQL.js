import { vi } from "vitest";

// An account as the API lists it, with the folder its uploads go into.
const accountWithFolder = (id, rootFolderId) => ({
  __typename: "Account",
  id,
  spilloverId: null,
  senalysisBusinessId: null,
  name: id,
  rootFolderId,
  integrations: { __typename: "Integrations", canva: null },
});

const uploadedFile = ({ name, type, size }) => ({
  __typename: "FileEntry",
  id: `file-${name}`,
  name,
  mimetype: type,
  updatedAt: null,
  url: `https://files.example/${name}`,
  thumbnailUrl: null,
  size,
  favoritedAt: null,
});

// What a GraphQL request asks for, with its files when it is a multipart one.
function readRequest(body) {
  if (typeof body === "string") return { ...JSON.parse(body), files: [] };

  return {
    ...JSON.parse(body.get("operations")),
    files: [...body.values()].filter((part) => part instanceof File),
  };
}

const answers = {
  GetCurrentUserWithAccounts: ({ accounts }) => ({
    currentUser: { __typename: "User", id: "user-1", role: "user", accounts },
  }),
  GetAccountFolder: ({ variables }) => ({
    account: {
      __typename: "Account",
      id: variables.accountId,
      folder: {
        __typename: "Folder",
        id: variables.folderId,
        name: "Home",
        folderChain: [],
        entries: [],
      },
    },
  }),
  UploadFiles: ({ files }) => ({ uploadFiles: files.map(uploadedFile) }),
};

// Answers every GraphQL request with `statuses[n]` (200 past the end of the list) and records
// what each one carried. `onUpload` hears of each upload's folder and files, and returns the status
// to answer it with, or a promise of one to hold the answer back.
function stubGraphQL(statuses = [], { accounts = [], onUpload } = {}) {
  const requests = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, init) => {
      let status = statuses[requests.length] ?? 200;
      requests.push({
        url,
        authorization: new Headers(init.headers).get("authorization"),
      });
      const { operationName, variables, files } = readRequest(init.body);
      if (operationName === "UploadFiles") {
        status = await onUpload({ folderId: variables.folderId, files });
      }
      const body =
        status === 200
          ? { data: answers[operationName]({ accounts, variables, files }) }
          : { error: "refused" };

      return new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    }),
  );

  return requests;
}

export default stubGraphQL;
export { accountWithFolder };
