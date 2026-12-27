import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import cache from "../src/cache";
import { answerOpenSignIns } from "./helpers";

afterEach(async () => {
  // A silent sign-in still waiting is shared by the whole page (it lives in module scope), so it
  // is answered before the next test starts, as leaving the page would end it.
  await answerOpenSignIns();
  // Testing Library cleans up by itself only where `afterEach` is a global, and this suite imports
  // it from vitest instead.
  cleanup();
  // The Apollo cache lives in module scope too. Its watches go with it, or the reset would send
  // the queries of unmounted widgets again.
  await cache.reset({ discardWatches: true });
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
  // The drag and drop manager lives in module scope, with any drag a test left unfinished.
  window.dispatchEvent(new Event("dragend"));
  // Stand-in popups live outside what `cleanup` unmounts.
  document.body.replaceChildren();
});
