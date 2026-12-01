# Gylio as an installed Claude artifact

Status: the **single-file build works inside a sandboxed frame** (verified in Chromium, see "How it was checked").
Whether Claude can *install* an artifact as an app is **not confirmed by the sources read** (see "What is and is not confirmed").

## What is and is not confirmed (primary sources, read 2026-12-01)
| Claim | Evidence |
|---|---|
| Artifacts are created/edited on web and Claude Desktop; iOS/Android can **view and edit**, not change sharing | Claude Help, "What are artifacts" (Where you can use artifacts) |
| Artifacts can call Claude, connect apps, and store data (100 MB / 25,000 docs per artifact; files 20 MB each, 1 GB total); legacy artifacts: 20 MB text only | Claude Help, same article, "Store data in an artifact" |
| Charts/tables/diagrams libraries ship with the desktop app and work offline | Cowork changelog v2.37337.1 |
| **Install as a Mac/Windows app** | Not in the Help articles or the changelog text read. Mentioned only in the task brief (claude-artifacts MCP notes). **Unverified by me.** |
| **Install on iOS/Android** | **No source found.** Help says mobile can view/edit artifacts. Treat as unconfirmed. |
| iframe sandbox flags, CSP, allowed hosts, service workers, payments | Not documented in the pages read. The sandbox below is therefore the *strictest plausible* one (`sandbox="allow-scripts"`, opaque origin), which any real host should be at least as permissive as. |

Not read: claudeissues.com reports (blocked by the fetch tool, `ROBOTS_UNREACHABLE`) and code.claude.com/docs/en/artifacts. A third-party mirror of the runtime contract (skills.sh, unverified) lists capabilities `artifact, assets, comments, db, downloads, files, mcp, sample, ...` and says a page must "design for absence" of any of them.

## Architecture
`npm run build:artifact` -> `dist-artifact/index.html` (about 1.5 MB, 0.54 MB gzipped; the Artifact page limit is 16 MB). Config: `vite.artifact.config.ts`; pure helpers `scripts/artifact/inline.mjs`.

| Concern | Site / PWA | Artifact build |
|---|---|---|
| Files | many, fetched by address | one HTML: script, CSS, fonts (data URIs), both language catalogues inlined |
| Routing | `createBrowserRouter` + base path | `createMemoryRouter`; `#/route` links followed by `followHashLinks` |
| Service worker, manifest, icons | yes | none (a frame cannot register one) |
| `localStorage` / `sessionStorage` | real | real if allowed, else in-memory (`storageFallback.ts`), nothing kept after close |
| Auth (Clerk) | on | **off**: Clerk needs a fixed origin; the build ignores `.env` |
| Cloud sync / billing | Worker at same origin | off unless `VITE_API_BASE_URL` is set *and* the Worker allows the page's origin (CORS) |
| CSP | per `csp.config.js` | meta tag in the file: inline only, no network (or only the API origin), no `unsafe-eval` |

## Incompatibilities found and fixed
1. `__VITE_PRELOAD__ is not defined`: the inlining plugin ran before Vite filled its dynamic-import marker. Fixed with `generateBundle.order = 'post'`; the build test fails without it (checked by reverting).
2. `new URL('about:srcdoc')` threw in React Router's browser and hash routers. Fixed with the memory router.
3. `localStorage` reads threw `SecurityError` while drawing (the Tasks screen crashed after onboarding). Fixed by the storage fallback, loaded first.
4. Absolute `/manifest.json`, `/favicon.svg`, icons would 404; stripped. Service worker registration is skipped.

## Trade-offs (stated, not absorbed)
- **No persistence in the strictest sandbox.** Data lives only while the page is open. The alternative is to write through the host's storage (`db` / `artifact.publish`), but that contract is not documented in what I could read, so building to it would be guessing. Open item.
- **No account, no sync, no payments in the artifact.** Clerk and Paddle need a fixed origin and external frames. Rejected alternative: embedding the live site in an iframe (still needs the host CSP to allow gylio.app, which is undocumented).
- **No browser Back/forward or deep links** (memory router). Rejected: hash router, which crashes in `about:srcdoc`.
- **Fonts inlined (about 1 MB of the file)** so it works offline; costs load time over a slow link.
- **Speech, reminders and notifications** may be blocked by the sandbox; not tested.

## Differences are shown first, and must be accepted
Every difference above that a person would notice is listed in `ArtifactNotice` (English and es-PE), a modal dialog that appears on every open of the artifact build and stays until the person accepts it (no Escape, no click-outside). The storage line is truthful: it says nothing is saved only when the storage fallback is active. Any new limitation in the artifact build must be added to that list (`shell.artifactNotice*` keys). Rejected: a silent footer note (easy to miss, the person may enter data first).

## How it was checked
Playwright/Chromium, the built file as `srcdoc` of `<iframe sandbox="allow-scripts">`: onboarding, Tasks screen, `#/privacy` navigation render; no page errors, no failed requests. Automated: `src/core/utils/artifactBuild.test.ts` builds the file and asserts it is self-contained. Not tested: a real Claude host, Claude Desktop, iOS, Android.

## Next steps once a host is available
1. Open `dist-artifact/index.html` as an artifact in Claude Desktop; record the real sandbox flags and CSP here.
2. If the host offers storage, add a `StorageAdapter` behind `storageFallback`.
3. Decide whether sync is wanted: needs the Worker to allow the artifact's origin.
