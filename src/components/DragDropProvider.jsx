import { createDndContext, DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";

let pageManager;

// react-dnd ends a drag of the page's own (a link, a picture, selected text) when it is dropped or
// leaves the page, and one that is cancelled does neither. Left open, it makes the next files
// dropped count as part of it. `dragend` comes after every such drag, and never for files from the
// computer. react-dnd has no public call for this.
function endPageDrag() {
  const backend = pageManager.getBackend();
  backend.endDragNativeItem();
  backend.enterLeaveCounter.reset();
}

// One manager for as long as the page lives, shared by every library on it. react-dnd makes a new
// one for a library that opens after the last one closed, which throws while the old one still
// holds the window for a drag that has not ended.
function getPageManager() {
  if (!pageManager) {
    pageManager = createDndContext(HTML5Backend).dragDropManager;
    window.addEventListener("dragend", endPageDrag, true);
  }
  return pageManager;
}

function DragDropProvider({ children }) {
  return <DndProvider manager={getPageManager()}>{children}</DndProvider>;
}

export default DragDropProvider;
