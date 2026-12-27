# AGENTS.md

Guidance for coding agents working in this repository. `CLAUDE.md` is a symlink to this file. Team
policy for every Spillover repo (production, secrets, how the apps fit together, running suites) is
in the [workspace `AGENTS.md`](https://github.com/Spillover-Software-Group/spillover-workspace/blob/main/AGENTS.md).

<!-- BEGIN shared/before-you-branch.md (written by bin/sync-shared-docs in spillover-workspace: edit the source there) -->
## Before you branch

This checkout is shared with other people and with coding agents, so it may be sitting on someone
else's feature branch with uncommitted work. Never branch off whatever `HEAD` happens to be.
Confirm where you are, then branch off the remote default, which in this repo is **`master`**:

```shell
git status -sb
git fetch origin && git switch -c <ticket> origin/master
```
<!-- END shared/before-you-branch.md -->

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

`npm run build` is a check too: the host apps install this package straight from git, so a tree
that does not build breaks them.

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
(`allowJs: true, checkJs: false`; this package has no TypeScript files). A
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
host apps install this package from git with `engine-strict` on, across different Node majors, and
an exact `engines` here would make their installs refuse too: the loose `engines.node`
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

**File browser UI**: built on Chonky. `src/hooks/useFileActions.jsx` defines custom actions (`defineFileAction`) and maps action ids → handler hooks (`useDeleteFilesAction`, `useMoveFilesAction`, etc.), with the available action set varying per media browser. Mutation hooks go through `useMutationAndRefetch`, which auto-refetches the current browser's folder query. Chonky's built-in DnD provider is disabled; everything that uses `useDrop` sits in our `DragDropProvider`, which holds the page's one drag and drop manager (two HTML5 backends would conflict).

## Tests

Vitest with jsdom and Testing Library for React, pinned exactly in `package.json` at the last
release lines that support the React and Vite this package builds with; jsdom is pinned at the one
version every frontend in the monorepo runs.
Tests mirror their subject under `test/`, with the one setup file and the shared helpers
(`renderWidget`, a GraphQL `fetch` stub, sign-in messages) beside them. Fake only what is outside the
widget: `fetch`, `window.open`, `postMessage` events, `navigator.locks`, page visibility, timers.
Never mock the widget's own hooks or components. The pending silent sign-in and the Apollo cache
live in module scope, so `test/setup.js` answers any open sign-in and resets the cache after each
test; a new piece of module state needs the same. Testing Library's `waitFor` and `findBy*` hang
under fake timers: advance time with the `advanceTime` helper and assert after it.

<!-- BEGIN shared/testing-rules.md (written by bin/sync-shared-docs in spillover-workspace: edit the source there) -->
## Testing rules

These rules hold in every Spillover repo. This repo's own helpers, worked examples and exceptions
are in its other sections, and where they are more specific, they win in this repo.

1. **Mock only at boundaries**: HTTP (`fetch`, Apollo `MockedProvider`), the clock, randomness,
   third-party SDKs and UI libraries. Never the module, component or hook under test, and never a
   sibling module in the same repo. If a page cannot be tested without stubbing its children,
   render the real tree and test the children.
2. **Assert outcomes, not calls**: rendered text, returned value, outbound request payload.
   `toHaveBeenCalledWith` only when the collaborator is the boundary under test; never on loggers.
3. **Public interfaces only**: no `send(:private)`, no `remove_instance_variable`, no
   `new Component(props)` with a patched `setState`.
4. **One behavior per test**, named as a sentence; a name that needs "and" or a comma is two tests.
5. **Real assertions**: `not.toThrow()`, `toBeDefined()` on a `getBy*`, `toBeInTheDocument()` on a
   stub's `data-testid` and "renders without crashing" are not assertions.
6. **No styling or structure as behavior**: no Tailwind or `.fa-*` class assertions, no
   `container.querySelector(".class")`; query by role, label or text and assert the state the class
   represents.
7. **No sleeps, no wall clock**: `findBy*`/`waitFor` or fake timers; `travel_to` or an injected
   `now`; fire-and-forget code returns a promise the test can await.
8. **HTTP contracts through the real stack**: GraphQL via schema execution with a real current
   user, Express/Koa via supertest, Rails controllers via request tests. Every authenticated
   endpoint and mutation has a denial test.
9. **Shared setup lives in one place** per repo (factories with valid defaults, one render helper,
   one DB helper, one console policy); copying a fixture builder or a mock into a second file is a
   review blocker.
10. **Suites run silent**: any warning or console output on a run is a failure to fix at the
    source; silencing `console.error` is allowed only in a test that asserts the message.
11. **A test may pin a known bug only with a tracker id** in its name (`[BUG <id>]`) and a link in a
    comment; auth and money bugs are fixed, not pinned.
12. **Coverage follows risk, not the coverage number**: auth, permissions, money and cross-service
    sync first; a file with a single "renders ..." test is not added.
13. **Every repo has a suite**, every Rails `test_helper.rb` blocks the network, and shared
    components are tested once in `frontend-shared` and mirrored into their engage fork.
14. **Tests stay fast.** A real wait reached from a test (a `sleep`, a retry backoff, a rate-limit
    pause, a polling interval) is a defect: inject the sleeper or clock and hand the test one that
    waits for nothing. A test that fails only under load is a race to fix, never a timeout to raise
    or a rerun to add. A test over about a second on an idle machine gets a look at what it spends
    the time on before more tests are written like it. The worked example is the "Keeping the suite
    fast" section of engage-api's `AGENTS.md`.
15. **Order only what the code orders.** Rows read with no `ORDER BY`, an association with no
    order, and results that arrive as they finish (a race, a queue, events from workers) have no
    order: compare them sorted or as a set. `Promise.all` and `map` keep their input's order. An
    order with ties is no order: rows made in one frozen instant tie on `created_at`, so the code
    adds a tiebreaker (the id). Picking one row out of several matches needs an order too. When the
    order matters to a person, order it in the code and test that order.
16. **If the code under test reads the clock, or the test writes a date, the test freezes `now` at
    an instant written in the test, for the whole test.** Every call into the code runs inside the
    freeze, not only the ones that look like they are about time. Every other date is written
    relative to that instant, never as a fixed date that will one day be the past. Freeze the date
    only (`travel_to`; in Vitest `vi.useFakeTimers({ toFake: ["Date"], now })`): faked timers stall
    Testing Library's waits. A debounce, backoff or poll the test must get past is still faked and
    advanced (rule 14), never waited out. Edges whose meaning depends on when the suite runs (a
    month's first minutes, midnight, a clock change, a time zone, a window a library counts in) are
    tested on purpose, at the edge.
17. **Wait for what a person would wait for.** Focus, scroll position, the page title, and anything
    that appears after a request or a timer are asserted through `findBy*` or `waitFor`, even when
    the test has just waited for something else on the screen. What the same render already shows
    stays a `getBy*`: each wait costs a timer turn. Before a click or typing that depends on loaded
    data, wait for the control to show it (the field holds its value, the button is enabled). Every
    query that returns a promise is awaited. A state that lasts only while a request is in flight
    is held open with the repo's held-response helper and released by the test; a number in a
    mock's `delay` is a sleep, and an answer that never comes schedules no timer. A wait costs
    nothing when the outcome is already there; never wait out a timeout to show that something did
    not happen: assert its absence once the thing that does happen has shown.
18. **Nothing a test starts outlives it, and tests that share a store never collide.** Timers,
    intervals, sockets, threads and pending requests end in teardown; a library's own timers are
    switched off in the shared helper. A request the test started is awaited, not polled for.
    Where files share a store (one database for every file, a cache, a folder, a port), a test
    makes its own ids and keys, and deletes and counts only the records it made. Where the suite
    isolates for you (a transaction per test, a database per file), counting a whole table is fine,
    and emptying one stays the shared helper's job (rule 9). A test server listens on the address
    its requests are sent to, through the repo's one request helper. A collision is fixed in the
    test's own data, never by running fewer tests at once or by wiping the database between tests.
19. **Depend on nothing about the checkout or the machine.** Assert on meaning (an error class, a
    status), not on text that carries a database name, a path or a tool version. A test that could
    not run fails the run: a skip for a missing service is allowed only when a person ran the suite
    without that service on purpose, and the suite then says how many tests it skipped.
20. **Reach the first assertion by the shortest real path.** Every step between a test's start and
    its assertion is a timer turn a busy machine stretches, under a deadline that stays put. Render
    the smallest real unit that owns the behaviour, with its real children and its own queries; the
    page only when the claim is about the page. Type only when typing is the behaviour; otherwise
    fill a field in one step (user-event's `paste`, or the repo's fill helper). Setup makes only
    what the test reads. A test that needs more than a second on an idle machine is too long a
    chain, never a reason for a longer wait.
<!-- END shared/testing-rules.md -->

## Constraints from being embedded in host apps

- **Never use native `<form>` or default-submit buttons.** The library gets nested inside host-app forms (Senalysis), and a real form/submit would submit the parent form. `GenerateImage.jsx` uses a `role="form"` div, `type="button"`, and manual Enter-key/submit handling — follow that pattern.
- **Tailwind classes must use the `sml-` prefix**, and preflight is disabled (`tailwind.config.js`) so styles don't leak into or clash with the host page. Spillover brand colors are defined there as `spillover-color1..11`.
- Icons are Font Awesome class strings resolved through the `icons` map in `useOptions` (hosts can override them); the host page provides Font Awesome — it's only a devDependency here for the dummy app.
- Keep code React 16-compatible (no APIs newer than the peer-dep floor); the dummy app itself uses the legacy `react-dom` `render`.

<!-- BEGIN shared/maintaining-this-file.md (written by bin/sync-shared-docs in spillover-workspace: edit the source there) -->
## Maintaining this file

This is orientation for someone who has never seen the repo, not a changelog. A reader should get
through the whole thing in a few minutes, and it should still be accurate a year from now.
`CLAUDE.md` is a symlink to this file. Keep one instructions file: point any other tool at this one
rather than adding a second.

**Add an entry only if it is** an architectural fact spanning several files, an invariant that new
code must not break, or a command you cannot guess. Write the rule, not its history.

**Do not add**: the reasoning behind a particular bug fix, how a feature evolved, the behavior of
one screen or endpoint, or a rule that lives inside one file. Those go in a comment next to the
code, in the test name, or in the PR. Leave out history words ("used to", "replaced", "now"),
version numbers (point at the pin file instead) and counts that will drift.

**Two smells.** An entry only a reader who already knows the feature can follow is a code comment.
A section longer than a screenful has a code comment hiding in it. When you add something, look for
something to delete, and remove a wart rather than document it.

`README.md` covers how to run and test the code; keep it current for the same reasons. The split is
worth preserving: the README is for a person getting the code running, this file is for whoever
has to change it.

Sections between `<!-- BEGIN shared/... -->` and `<!-- END shared/... -->` lines are copied from
the `spillover-workspace` repo by its `bin/sync-shared-docs`. Change the source there, then run
the script; an edit made here is reported as drift and overwritten.
<!-- END shared/maintaining-this-file.md -->

The embedding constraints above are the clearest examples of an invariant worth an entry.
