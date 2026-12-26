import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { pickFiles, renderWidget, storeTokenInBrowser } from "../helpers";
import stubGraphQL, { accountWithFolder } from "../stubGraphQL";

const ACCOUNTS = [
  accountWithFolder("account-1", "folder-1"),
  accountWithFolder("account-2", "folder-2"),
];

const photos = (count) =>
  Array.from(
    { length: count },
    (_, n) => new File(["photo"], `photo-${n}.jpg`, { type: "image/jpeg" }),
  );

const names = (files) => files.map((file) => file.name);

// Renders the upload area with its account open, and records each upload the API gets.
// `answerUpload(n)` gives the status the nth one is answered with, or a promise of it.
async function renderUploadArea({ answerUpload = () => 200, ...props } = {}) {
  const uploads = [];
  stubGraphQL([], {
    accounts: ACCOUNTS,
    onUpload: (upload) => {
      uploads.push(upload);
      return answerUpload(uploads.length);
    },
  });
  storeTokenInBrowser();

  const onSelectedAccountChange = vi.fn();
  const openAccount = async (id, render) => {
    const result = render({ defaultAccountId: id, onSelectedAccountChange });
    await waitFor(() =>
      expect(onSelectedAccountChange).toHaveBeenLastCalledWith(id),
    );
    return result;
  };
  const { setProps } = await openAccount("account-1", (more) =>
    renderWidget({ ...props, ...more }),
  );

  return { uploads, switchAccount: (id) => openAccount(id, setProps) };
}

// The status of each refusal logged: the Apollo link logs it, then the hook, inside Apollo's error.
const loggedStatuses = (logged) =>
  logged.mock.calls.map(([error]) => (error.networkError ?? error).statusCode);

describe("uploading files", () => {
  it("sends a small selection in one request", async () => {
    const { uploads } = await renderUploadArea();

    pickFiles(photos(50));

    expect(await screen.findByText("Files uploaded!")).not.toBeNull();
    expect(uploads.map(({ files }) => files.length)).toEqual([50]);
  });

  it("sends a large selection in several requests that hold each file once", async () => {
    const { uploads } = await renderUploadArea();
    const files = photos(120);

    pickFiles(files);

    expect(await screen.findByText("Files uploaded!")).not.toBeNull();
    expect(uploads.map((upload) => upload.files.length)).toEqual([50, 50, 20]);
    expect(uploads.flatMap((upload) => names(upload.files))).toEqual(
      names(files),
    );
  });

  it("waits for each answer before the next request", async () => {
    const first = Promise.withResolvers();
    const { uploads } = await renderUploadArea({
      answerUpload: (n) => (n === 1 ? first.promise : 200),
    });

    pickFiles(photos(60));
    expect(await screen.findByText("Uploading files...")).not.toBeNull();
    await waitFor(() => expect(uploads).toHaveLength(1));
    first.resolve(200);

    expect(await screen.findByText("Files uploaded!")).not.toBeNull();
    expect(uploads).toHaveLength(2);
  });

  it("says how many files are done between requests", async () => {
    const second = Promise.withResolvers();
    await renderUploadArea({
      answerUpload: (n) => (n === 2 ? second.promise : 200),
    });

    pickFiles(photos(60));

    expect(
      await screen.findByText("Uploading files... 50 of 60 done"),
    ).not.toBeNull();
    second.resolve(200);
    expect(await screen.findByText("Files uploaded!")).not.toBeNull();
  });

  it("puts every file in the folder that was open at the start", async () => {
    const first = Promise.withResolvers();
    const { uploads, switchAccount } = await renderUploadArea({
      answerUpload: (n) => (n === 1 ? first.promise : 200),
    });

    pickFiles(photos(60));
    await waitFor(() => expect(uploads).toHaveLength(1));
    await switchAccount("account-2");
    first.resolve(200);

    expect(await screen.findByText("Files uploaded!")).not.toBeNull();
    expect(uploads.map(({ folderId }) => folderId)).toEqual([
      "folder-1",
      "folder-1",
    ]);
  });

  it("hands the host every uploaded file at once", async () => {
    const handleUploaded = vi.fn();
    await renderUploadArea({ handleUploaded });
    const files = photos(60);

    pickFiles(files);

    await screen.findByText("Files uploaded!");
    expect(handleUploaded).toHaveBeenCalledTimes(1);
    expect(names(handleUploaded.mock.calls[0][0])).toEqual(names(files));
  });
});

describe("an upload that fails part of the way", () => {
  const refuseSecond = (n) => (n === 2 ? 500 : 200);

  it("sends nothing more", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const { uploads } = await renderUploadArea({ answerUpload: refuseSecond });

    pickFiles(photos(120));

    await screen.findByText(/^Only 50 of 120/);
    expect(uploads).toHaveLength(2);
    expect(loggedStatuses(logged)).toEqual([500, 500]);
  });

  it("says how many files were uploaded", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    await renderUploadArea({ answerUpload: refuseSecond });

    pickFiles(photos(120));

    expect(
      await screen.findByText(
        "Only 50 of 120 files were uploaded. Check the folder before you try the others again.",
      ),
    ).not.toBeNull();
    expect(loggedStatuses(logged)).toEqual([500, 500]);
  });

  it("hands the host the files that were uploaded", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const handleUploaded = vi.fn();
    await renderUploadArea({ answerUpload: refuseSecond, handleUploaded });
    const files = photos(120);

    pickFiles(files);

    await screen.findByText(/^Only 50 of 120/);
    expect(handleUploaded).toHaveBeenCalledTimes(1);
    expect(names(handleUploaded.mock.calls[0][0])).toEqual(
      names(files.slice(0, 50)),
    );
    expect(loggedStatuses(logged)).toEqual([500, 500]);
  });

  it("selects the files that were uploaded when the host asks for that", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const handleSelected = vi.fn();
    await renderUploadArea({
      answerUpload: refuseSecond,
      autoSelect: true,
      handleSelected,
    });
    const files = photos(120);

    pickFiles(files);

    await screen.findByText(/^Only 50 of 120/);
    expect(handleSelected).toHaveBeenCalledTimes(1);
    expect(names(handleSelected.mock.calls[0][0])).toEqual(
      names(files.slice(0, 50)),
    );
    expect(loggedStatuses(logged)).toEqual([500, 500]);
  });
});

describe("an upload of which nothing got in", () => {
  it("says so without a count", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    await renderUploadArea({ answerUpload: () => 500 });

    pickFiles(photos(60));

    expect(await screen.findByText("Error uploading files!")).not.toBeNull();
    expect(loggedStatuses(logged)).toEqual([500, 500]);
  });

  it("does not reach the host", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const handleUploaded = vi.fn();
    const handleSelected = vi.fn();
    await renderUploadArea({
      answerUpload: () => 500,
      autoSelect: true,
      handleSelected,
      handleUploaded,
    });

    pickFiles(photos(1));

    await screen.findByText("Error uploading files!");
    expect(handleUploaded).not.toHaveBeenCalled();
    expect(handleSelected).not.toHaveBeenCalled();
    expect(loggedStatuses(logged)).toEqual([500, 500]);
  });

  it("sends no request for a file the library does not take", async () => {
    const { uploads } = await renderUploadArea({ handleUploaded: vi.fn() });

    pickFiles([new File(["x"], "notes.exe", { type: "application/x-exe" })]);

    expect(await screen.findByText("Invalid files!")).not.toBeNull();
    expect(uploads).toEqual([]);
  });
});
