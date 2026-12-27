import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  dragPageLink,
  dropFiles,
  dropZones,
  photos,
  renderUploadArea,
} from "../helpers";

const sizes = (uploads) => uploads.map(({ files }) => files.length);

describe("drag and drop", () => {
  it("opens again after a drag of the page that never ended", async () => {
    const { unmount } = await renderUploadArea();
    dragPageLink();
    unmount();

    await renderUploadArea();

    expect(dropZones()).toHaveLength(1);
  });

  it("takes the first files dropped after a drag of the page", async () => {
    const { uploads } = await renderUploadArea();
    fireEvent.dragEnd(dragPageLink());

    dropFiles(photos(2));

    expect(await screen.findByText("Files uploaded!")).not.toBeNull();
    expect(sizes(uploads)).toEqual([2]);
  });

  it("gives files to the one of two libraries they are dropped on", async () => {
    const [first, second] = [vi.fn(), vi.fn()];
    await renderUploadArea({ handleUploaded: first });
    await renderUploadArea({ handleUploaded: second });

    dropFiles(photos(3), dropZones()[1]);

    await waitFor(() => expect(second).toHaveBeenCalledOnce());
    expect(second.mock.lastCall[0]).toHaveLength(3);
    expect(first).not.toHaveBeenCalled();
  });
});
