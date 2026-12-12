# AGENTS.md

Guidance for coding agents working in this repository. `CLAUDE.md` is a symlink to this file.

## Before you branch

This checkout is shared with other people and with coding agents, so it may be sitting on someone
else's feature branch with uncommitted work. Never branch off whatever `HEAD` happens to be.
Confirm where you are, then branch off the remote default, which in this repo is **`master`**:

```shell
git status -sb
git fetch origin && git switch -c <ticket> origin/master
```

## What this is

`@spillover/media-library`: an **embeddable React component library, not a standalone app**. Other Spillover apps (SENALYSIS, ENGAGE, Accounts) import the default `MediaLibrary` component, or the `GenerateImageStandalone` / `UploadAreaStandalone` exports, from `src/main.jsx`, and mount it inside their own pages. It talks to the media-library Rails API (`../api`) over GraphQL. Both repos are submodules of the `media-library` orchestrator, which owns the Docker/dip dev environment.

Being embedded is the central constraint here, and it has its own section below. Read it before touching forms, styling, or anything React-version-sensitive.

## Commands

```shell
npm start          # Vite dev server on :1234, serves the dummy harness app
npm run build      # builds dist/media-library.es.js + dist/style.css (ES lib)
npm run check      # biome check . && knip - read-only, this is the verification command
npm run fix        # biome check --write . - MODIFIES FILES, never run it to verify
npm test           # Vitest suite under jsdom, single run
```

`npm run build` is the remaining check: three apps install it straight from git, so a tree that
does not build breaks them.

`npm run check` gets there through a list of
per-file rule suppressions at the end of `biome.jsonc`, covering findings that already existed when
a rule was turned on. **Do not add an entry there to make your own code pass; fix the code.** Deleting an
entry after cleaning a file up is always welcome, and is how that list is meant to shrink. Never run
`biome check --write` on a rule you have not first confirmed by reading the code.

The test-only rules Biome has no built-in for (the team's testing rules: raised limits, sleeps,
fake clocks, `querySelector`, class assertions and the rest) are plugins from the `@spillover/lint`
dev dependency, loaded in the `test/**` override of `biome.jsonc`; its README lists what each one
flags. A plugin fails open, so `test/lint/canary.js` holds one suppressed line per rule, and the
check fails when a rule stops matching there. Biome reads the rules from `node_modules`, so a
checkout without them installed fails the check with "Cannot read file": run `npm install`. The
files that broke a rule when it was turned on sit in the generated block at the end of
`biome.jsonc`, written by `npx biome-baseline .`; `npm run check` runs `biome-baseline . --check`,
which writes nothing and fails when the block and the code disagree.

`tsconfig.json` exists only so Biome's `noUnresolvedImports` can read path aliases from it
(`allowJs: true, checkJs: false`; this package has no TypeScript files and none are planned). A
package with no `exports` map and no root `index` file — `chonky`, `react-dnd`, and their kin —
needs its real entry point named under `paths`, because Biome's resolver never reads `main` or
`module`. `knip.jsonc` restricts knip to dead files, dependency drift, unlisted imports and
duplicates: unused *exports* are not checked, because `useFolder/queries.js` reaches most of its
named exports through a dynamic `queries[key]` lookup that no static tool can trace, and sorting
genuine dead exports from that pattern is its own pass.

Or via Docker/DIP from the `media-library/` repo root: `dip provision` (once), `dip up -d`, `dip c check` (this package's lint), `dip c s` (client dev server), `dip c test` (this package's suite), `dip c npm <cmd>`, `dip a s` (API server on :3030).
The container has its **own `node_modules`**, a named Docker volume, not the host tree, so the two can
hold different dependency versions and the container is stale after any `package-lock.json` change
until someone runs `dip c npm ci` in it. If a container-side `check` fails on the config itself
while the host-side one passes, that is what happened.

`dip check` and `dip test` in the parent repo run every service's `check`/`test`; `dip c check` and
`dip c test` run only this one.

Local development uses the dummy app (`index.html` → `dummy/App.jsx`), which mounts the components with `mode="development"` so they hit the local API at `localhost:3030` instead of production. Endpoints are hardcoded in `src/config/index.js`, one set per `mode` prop value (`production`, `staging`, `development`); any other value gets production's.

Runtime versions are pinned in `mise.toml`, and `package.json` repeats the Node and the npm it
ships with under `devEngines`, so `npm install`, `npm ci` and `npm run` stop with an
`EBADDEVENGINES` error under anything else. Run `mise install` once so a host-native run uses the
same versions the container does. The pin lives in `devEngines` rather than `engines` because the
host apps install this package from git with `engine-strict` on, across three different Node
majors, and an exact `engines` here would make their installs refuse too: the loose `engines.node`
stays, since it is what the built bundle really needs. One gap to know about: an npm older than the
pinned one has never heard of the field and installs in silence, so a Node installed outside your
version manager gets no warning at all.

## Releasing

`dist/` is committed — it IS the consumable artifact (consumers install from this git repo). To release: bump `version` in `package.json`, run `npm run build`, and commit `dist/` along with the source. The `postbuild` script is a `perl -pi` hack that hides `useInsertionEffect` from bundlers so the build stays compatible with React 16 hosts. Keep it portable: this build runs on Linux in the dev container as well as on macOS, so BSD-only `sed -i ''` syntax breaks it. React/ReactDOM are externals/peer deps (>= 16) — never bundle them.

## Architecture

**Provider stack** (`src/main.jsx` → `src/Wrapper.jsx`): `AuthProvider` → `OptionsProvider` → `ApolloProvider` → `AccountsProvider`. All host-app props (`handleSelected`, `selectableFileTypes`, `maxSelectableSize`, `autoSelect`, `icons`, …) flow into `OptionsProvider` and are read anywhere via `useOptions()`. Several options accept a value or a predicate function. Every file reaches the host's `handleSelected` through `useHandOverFiles`; a new path that hands files over goes through it too. For a host that passes `selectableMedia` it keeps back what `selectableFileTypes` or `maxSelectableSize` refuses and says why; any other host gets every file it opens, because full-page libraries use opening to show a file of any type.

**Auth** (`src/hooks/useAuth.jsx`, `src/hooks/auth/`): self-contained SSO through the API's `/sso`, which posts an `SSO_CALLBACK` message to the page that framed or opened it. **The sign-in never shows a form inside the widget.** With no usable token, `AuthProvider` runs `/sso?prompt=none` in a hidden frame; when that fails or does not answer in 10 seconds it shows `SignInPanel`, whose button opens `/sso` in a popup. Accept a sign-in message only from the frame or popup that was opened for it. Tokens live in localStorage, shared by every widget on the page and every tab, one per host `ownerId` (a few at most): a provider uses only the token for its own `ownerId`, so tabs whose hosts name different users never disturb each other, and an undefined `ownerId` (the host still loading its user) uses the most recent token. Every silent sign-in, the first and each renewal, runs one tab at a time (`navigator.locks`, then a re-read of the stored token), because each one is an authorize at Accounts. The token is renewed silently 2 minutes before it expires, only while the page is visible. Requests read the token as they are sent (`Wrapper.jsx`): a 401 renews once and retries once, and a failed renewal or a second 401 shows the panel. The Apollo link chain uses `createUploadLink` so mutations can carry multipart file uploads.

**Client-side state** (`src/cache.js`): Apollo reactive vars — `currentAccountId`, `currentMediaBrowser`, `currentFolderId`, `currentFolderName` — exposed as `@client` Query fields. GraphQL operations inject them with the `field @client @export(as: "var")` pattern, so queries/mutations automatically target the current account/folder without prop drilling. The `useCurrentX` hooks return `[value, reactiveVar]` — the var itself is the setter.

**Media browsers**: the sidebar switches `currentMediaBrowser` between `account` (My Media), `global` (Spillover Stock), `favorites`, `deleted`, and `canva`. Each key maps to a `{ query, extractFolder }` pair in `src/hooks/useFolder/queries.js`; `useFolder` runs the active one (polling every 1.5s, but only while inside the "Exported from Canva" folder). Adding a browser means adding a query there, a sidebar entry, and an actions list in `useFileActions`.

**File browser UI**: built on Chonky. `src/hooks/useFileActions.jsx` defines custom actions (`defineFileAction`) and maps action ids → handler hooks (`useDeleteFilesAction`, `useMoveFilesAction`, etc.), with the available action set varying per media browser. Mutation hooks go through `useMutationAndRefetch`, which auto-refetches the current browser's folder query. Chonky's built-in DnD provider is disabled; `MediaLibraryContainer` creates its own `DndProvider` so `UploadArea` can use `useDrop` (two HTML5 backends would conflict).

## Tests

Vitest with jsdom and Testing Library for React, at the last release lines that support React 17 and
vite 5, pinned exactly; jsdom is pinned at the one version every frontend in the monorepo runs.
Tests mirror their subject under `test/`, with the one setup file and the shared helpers
(`renderWidget`, a GraphQL `fetch` stub, sign-in messages) beside them. Fake only what is outside the
widget: `fetch`, `window.open`, `postMessage` events, `navigator.locks`, page visibility, timers.
Never mock the widget's own hooks or components. The pending silent sign-in and the Apollo cache
live in module scope, so `test/setup.js` answers any open sign-in and resets the cache after each
test; a new piece of module state needs the same. Testing Library's `waitFor` and `findBy*` hang
under fake timers: advance time with the `advanceTime` helper and assert after it.

## Constraints from being embedded in host apps

- **Never use native `<form>` or default-submit buttons.** The library gets nested inside host-app forms (Senalysis), and a real form/submit would submit the parent form. `GenerateImage.jsx` uses a `role="form"` div, `type="button"`, and manual Enter-key/submit handling — follow that pattern.
- **Tailwind classes must use the `sml-` prefix**, and preflight is disabled (`tailwind.config.js`) so styles don't leak into or clash with the host page. Spillover brand colors are defined there as `spillover-color1..11`.
- Icons are Font Awesome class strings resolved through the `icons` map in `useOptions` (hosts can override them); the host page provides Font Awesome — it's only a devDependency here for the dummy app.
- Keep code React 16-compatible (no APIs newer than the peer-dep floor); the dummy app itself uses the legacy `react-dom` `render`.

## Maintaining this file

This is orientation for someone who has never seen the repo, not a changelog. A reader should get through
the whole thing in a few minutes, and it should still be accurate a year from now.

**Add an entry only if it is** an architectural fact spanning several files, an invariant that new code
must not break (the embedding constraints above are the clearest examples), or a command you cannot guess.
Write the rule, not its history.

**Do not add**: the reasoning behind a particular bug fix, how a feature evolved, the behavior of one
component, or a rule that lives inside one file. Those go in a comment next to the code or in the PR.

**Two smells.** An entry only a reader who already knows the feature can follow is a code comment. A
section longer than a screenful has a code comment hiding in it. When you add something, look for
something to delete.

`README.md` covers how to run, build and release the library; keep it current for the same reasons.
