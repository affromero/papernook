# Changelog

All notable changes to Papernook are documented in this file.

## [0.6.0] - 2026-12-17

### Added

- Add a mobile-first phone web and PWA app shell (`<= 640px`) across
  Papernook with safe-area insets, bottom navigation, collapsible library
  filters and topic chips, a compact expandable paper and conversation header,
  bottom `Reading / Chat` switching, expandable PDF tools, two-finger PDF
  pinch zoom, and virtual-keyboard viewport handling.
  ([#132](https://github.com/affromero/papernook/pull/132), closes [#131](https://github.com/affromero/papernook/issues/131))
- Route host CLI providers through the Sidedoor CLI bridge and add Antigravity
  (`agy`) as a supported AI provider.
  ([#128](https://github.com/affromero/papernook/pull/128), closes [#127](https://github.com/affromero/papernook/issues/127))

### Changed

- Speed up opening library and external PDFs by streaming external viewer
  downloads, eliminating reader startup waterfalls, switching large library
  PDFs to 512 KB on-demand range chunks, reusing cached bibliographies, and
  caching immutable static assets cache-first in the service worker.
  ([#130](https://github.com/affromero/papernook/pull/130), closes [#129](https://github.com/affromero/papernook/issues/129))
- Publish verified `linux/arm64` container images and retain rollback tags per
  architecture.
  ([`c9662ca`](https://github.com/affromero/papernook/commit/c9662ca))
- Enlarge touch chat message actions to 32px, prevent paper summary flex
  clipping on iPad landscape, and prevent adjacent label overlap in the
  relationship graph.
  ([#132](https://github.com/affromero/papernook/pull/132))

### Fixed

- Retry offline session probes promptly after reconnect and recheck when an
  `online` event arrives mid-probe.
  ([#130](https://github.com/affromero/papernook/pull/130), closes [#129](https://github.com/affromero/papernook/issues/129))
- Reject missing sanitized preview fragments and update Sidedoor, npm
  dependencies, security advisories (`semver`, `cross-spawn`), and GitHub
  Actions.
  ([#116](https://github.com/affromero/papernook/pull/116), closes [#115](https://github.com/affromero/papernook/issues/115); [#118](https://github.com/affromero/papernook/pull/118), closes [#117](https://github.com/affromero/papernook/issues/117); [#119](https://github.com/affromero/papernook/pull/119); [#120](https://github.com/affromero/papernook/pull/120); [#121](https://github.com/affromero/papernook/pull/121); [#123](https://github.com/affromero/papernook/pull/123); [#124](https://github.com/affromero/papernook/pull/124); [#125](https://github.com/affromero/papernook/pull/125); [#126](https://github.com/affromero/papernook/pull/126); [`419a4d9`](https://github.com/affromero/papernook/commit/419a4d9); [`30ca487`](https://github.com/affromero/papernook/commit/30ca487))

## [0.5.0] - 2026-11-22

### Added

- Share annotated papers as public previews, independent forks, or approved
  collaborations that sync annotations, canvases, exercises, and published
  conversations. ([#84](https://github.com/affromero/papernook/pull/84))
- Import public Gemini, Grok, and Perplexity conversations and render their
  saved charts, maps, and other displays in Papernook.
  ([#99](https://github.com/affromero/papernook/pull/99))
- Preview imported artifacts, notebook outputs, and document attachments.
  Save private images of interactive displays for portable exports.
  ([#97](https://github.com/affromero/papernook/pull/97), [#96](https://github.com/affromero/papernook/pull/96), [#90](https://github.com/affromero/papernook/pull/90))
- Search the full PDF from its reader.
  ([#101](https://github.com/affromero/papernook/pull/101))

### Changed

- Speed up the library graph and reading list. At 1,000 papers, warm p95
  fell from 2.21 s to 110 ms for the graph and from 1.99 s to 150 ms for
  the reading list in a synthetic benchmark.
  ([#112](https://github.com/affromero/papernook/pull/112))
- Clarify sharing links and read-only controls, and prevent duplicate links.
  ([#105](https://github.com/affromero/papernook/pull/105), [#103](https://github.com/affromero/papernook/pull/103))

### Fixed

- Open PDF comments near the selected location, prevent overlapping tablet
  controls, and preserve raster figure colors in dark document appearance.
  ([#82](https://github.com/affromero/papernook/pull/82), [#80](https://github.com/affromero/papernook/pull/80))
- Preserve imported conversation layouts, links, and scroll position.
  ([#87](https://github.com/affromero/papernook/pull/87), [#86](https://github.com/affromero/papernook/pull/86))
- Apply a minimatch security patch and update dependencies and CI actions.
  ([#92](https://github.com/affromero/papernook/pull/92), [#93](https://github.com/affromero/papernook/pull/93), [#106](https://github.com/affromero/papernook/pull/106), [#107](https://github.com/affromero/papernook/pull/107), [#108](https://github.com/affromero/papernook/pull/108), [#109](https://github.com/affromero/papernook/pull/109))

## [0.4.0] - 2026-10-27

### Added

- Add PDF comment bubbles with profile names, and edit or delete your own
  comments. Comment changes rewrite unsigned PDFs; signed and encrypted PDFs
  cannot be edited. ([#77](https://github.com/affromero/papernook/pull/77))
- Build a Safari extension wrapper for iPhone and iPad.
  ([#77](https://github.com/affromero/papernook/pull/77))

### Changed

- Open the original paper from the reader and use the extension button to
  return to Papernook in the same tab.
  ([#77](https://github.com/affromero/papernook/pull/77))

### Fixed

- Preserve PDF figure colors in dark mode and show the password screen
  immediately after logging out.
  ([#77](https://github.com/affromero/papernook/pull/77))
- Resolve section references without mistaking author affiliations for
  headings. ([#70](https://github.com/affromero/papernook/pull/70), closes [#69](https://github.com/affromero/papernook/issues/69)) (reported by @affromero)
- Update dependencies and apply security fixes.
  ([#73](https://github.com/affromero/papernook/pull/73), [#71](https://github.com/affromero/papernook/pull/71), [#74](https://github.com/affromero/papernook/pull/74), [#75](https://github.com/affromero/papernook/pull/75), closes [#72](https://github.com/affromero/papernook/issues/72)) (reported by @affromero)

## [0.3.1] - 2026-10-19

### Fixed

- Settings offer current OpenAI and Claude models before discovery completes
  and when live discovery reports an error. Containers bundle Claude Code
  2.1.303 and Codex 0.163.0 to support the current models.
  ([#68](https://github.com/affromero/papernook/pull/68), closes [#67](https://github.com/affromero/papernook/issues/67))
- Chat drafts survive navigation, AI setup guidance matches the saved provider
  configuration, and household sessions resume without repeated passkey offers.
  ([#44](https://github.com/affromero/papernook/pull/44), [#50](https://github.com/affromero/papernook/pull/50))
- Apply dependency security fixes and current package and GitHub Actions updates.
  ([#62](https://github.com/affromero/papernook/pull/62), [#63](https://github.com/affromero/papernook/pull/63), [#64](https://github.com/affromero/papernook/pull/64), [#65](https://github.com/affromero/papernook/pull/65))

### Changed

- Access, credentials, and provider integration use the shared Sidedoor platform.
  Household access uses one shared password with local Admin setup and clearer
  security settings.
  ([#39](https://github.com/affromero/papernook/pull/39), [#43](https://github.com/affromero/papernook/pull/43), [#46](https://github.com/affromero/papernook/pull/46), [#48](https://github.com/affromero/papernook/pull/48))

## [0.3.0] - 2026-09-09

### Added

- Import private conversations and save papers or conversations for offline
  reading on your device. ([`769b939`](https://github.com/affromero/papernook/commit/769b939))
- Ask about selected text and citations, add referenced papers to the library,
  and browse a reading list of cited works you have not saved.
  ([`37f9aec`](https://github.com/affromero/papernook/commit/37f9aec), [#32](https://github.com/affromero/papernook/pull/32))
- Choose system, light, or dark appearance, with a separate light document
  option. ([`46569b3`](https://github.com/affromero/papernook/commit/46569b3), [`d0d249a`](https://github.com/affromero/papernook/commit/d0d249a))

### Changed

- Conversations use the paper reader layout with collapsible turns. Offline
  saving stays accessible in focus mode, with simpler toolbar actions.
  ([`6abb461`](https://github.com/affromero/papernook/commit/6abb461), [`46cba0f`](https://github.com/affromero/papernook/commit/46cba0f), [`e80fe7d`](https://github.com/affromero/papernook/commit/e80fe7d))
- PDFs load progressively, and captured PDFs are optimized for faster reading.
  ([`b4d7074`](https://github.com/affromero/papernook/commit/b4d7074), [`ce903d0`](https://github.com/affromero/papernook/commit/ce903d0))
- The `papernook` command supports in-place updates. CI publishes tested
  container images, and every Compose service has bounded logs.
  ([`9573606`](https://github.com/affromero/papernook/commit/9573606), [`029321f`](https://github.com/affromero/papernook/commit/029321f), [#34](https://github.com/affromero/papernook/pull/34))

### Fixed

- Citation previews resolve and highlight the referenced entry more accurately;
  reading positions preserve fitted zoom across different viewports.
  ([`6b292c6`](https://github.com/affromero/papernook/commit/6b292c6), [`4cecb4c`](https://github.com/affromero/papernook/commit/4cecb4c), [#33](https://github.com/affromero/papernook/pull/33))
- CLI credentials survive token rotation, Claude calls run in isolation, and
  Codex usage limits produce explicit errors.
  ([`7eba353`](https://github.com/affromero/papernook/commit/7eba353), [`7a767c2`](https://github.com/affromero/papernook/commit/7a767c2))
- Updated dependencies and patched image and YAML security advisories.
  ([#27](https://github.com/affromero/papernook/pull/27), [#28](https://github.com/affromero/papernook/pull/28), [#30](https://github.com/affromero/papernook/pull/30), [#31](https://github.com/affromero/papernook/pull/31), [#33](https://github.com/affromero/papernook/pull/33), [#34](https://github.com/affromero/papernook/pull/34)) Thanks @dependabot.

## [0.2.0] - 2026-08-18

The reader learns to follow citations, conversations become durable and
verifiable, capture stops blocking on slow downloads, and the browser extension
reaches the Mac App Store and the Chrome Web Store.

### Added

#### Browser extension

- Safari and Chrome extension that redirects PDFs from research hosts — arXiv,
  OpenReview, bioRxiv, medRxiv, ACL Anthology, NeurIPS, PMLR, and CVF — into
  the reader, with a toolbar button everywhere else that needs no site access
  until clicked, and per-site opt-in for additional hosts.
- The options page tests the connection when the server URL is saved and
  reports permission, reachability, and redirect-rule failures separately.
- Distribution pipeline for both stores: packaging, listing copy, reviewer
  instructions, generated screenshots, a review demo video, and a promo tile.

#### Reading and annotation

- Citation following: inline citations are detected in page text, the
  bibliography is indexed and matched to entries, and in-paper references
  resolve through their hyperref destinations, with a caption text-search
  fallback for papers that lack them.
- Reference previews work on papers without embedded citation links, and
  previewing is separated from editing so a hover no longer risks an edit.
- Annotations can be edited after saving, remote saves are picked up silently
  instead of demanding a reload, and truncated saves are rejected rather than
  written.
- Trackpad pinch zoom on desktop, and a draggable divider to resize the chat
  panel against the page.

#### Conversations

- Assistant messages render as markdown with KaTeX math and highlighted code.
- Conversations can be deleted whole or message by message, are named from the
  first query, keep their selection across a refresh, and offer sent-message
  history controls.
- Answers cite verified source links, render linked source excerpts, and drive
  the PDF pane when a paper reference or citation is clicked.
- Three.js blocks run in a sandboxed viewer with an inline runtime, readable
  overlays, reported failures, and in-context regeneration.
- Providers gain web access, vision-gated image attachments, live streaming
  deltas from the `claude-code` CLI, Codex model and effort discovery, and full
  paper text for CLI providers, with web-capable providers fetching the source
  when the extracted text is truncated.

#### Capture and library

- Capture is asynchronous end to end: `/add` returns a polling pending page,
  on-disk job markers survive renames, the inbox shows job cards, and the
  viewer captures inline with a spinner instead of navigating away.
- Inbox cards can be deleted, the review page offers existing topics as
  tappable chips, and papers link back to their original source.
- Every capture failure is logged, with dead-connection errors explained
  rather than surfaced raw.

#### Settings

- Model discovery results and profile avatar editing, with a clearer section
  hierarchy and simpler transitions.

### Changed

- The instance password is the only credential; per-profile passwords are gone
  and the sudo prompt asks once per page load.
- CLI AI providers reload their credentials from Settings without a restart.
- Tabs are titled by paper name.

### Fixed

- Mode toggles no longer phantom-save the document, and save versions compare
  weak-insensitively so annotations survive proxies that rewrite ETags.
- Long-running streams stay alive instead of timing out mid-answer.

### Security

- CLI providers spawn with an allowlisted environment and a pinned container
  credential path, and `OPENAI_API_KEY` no longer reaches Settings endpoints.
- Paper text is marked as untrusted source material, agent answers never
  auto-load images, and chat requires verified source links.
- `/add` gets its own lockout bucket, and the sandbox, extraction, and
  proxy-trust holes found in three review passes are closed.
- `html-to-text` is pinned to 9.0.5 to clear the `deepmerge-ts` advisory.

### Deployment notes

- The extension version tracks the repository version; the Chrome package
  refuses to build unless `package.json`, its lock, `extension/manifest.json`,
  and the release tag agree.

## [0.1.0] - 2026-07-20

Papernook v0.1.0 is the first source release of the self-hosted paper library.

### Added

- Filesystem-first paper storage with a rebuildable SQLite search index,
  topic and tag organization, citation exports, related-work discovery, and
  metadata-first Zotero synchronization.
- Browser and iOS capture flows for arXiv, OpenReview, direct PDFs, and
  publisher pages, with an inbox review step before papers reach WebDAV.
- PDF reading and annotation with highlights, text, Apple Pencil ink,
  internal-reference previews, exercises, expandable margins, and atomic
  saves.
- Shared visual canvases with PDF page synchronization, media assets, and
  production tldraw license validation.
- Per-paper AI conversations through configurable Anthropic, OpenAI, local
  OpenAI-compatible, Claude Code, and Codex providers.
- Per-profile private chats, capture tokens, and Zotero connections alongside
  a shared paper library, annotations, and canvases.
- Revocable, view-only paper sharing with optional immutable conversation
  snapshots.
- Docker Compose deployment, optional WebDAV compatibility, backup tooling,
  guided onboarding, and device connection instructions.

### Security

- Public deployments fail closed behind a distinct instance password and
  scrypt-hashed per-profile passwords, with session revocation, bounded request
  bodies, authentication backoff, global request throttling, and strict
  security headers.
- Public mode gates every hostname and shared-reading route, prevents signed
  invites from bypassing the password, and refuses tool-capable CLI AI
  providers.
- The runtime container runs as a non-root user and is assembled from an
  allowlisted standalone artifact that excludes repository source, tests,
  documentation, local environment files, and private data.
- CI pins third-party actions and the base image, scans full Git history for
  secrets, runs CodeQL and dependency auditing, and smoke-tests the hardened
  container.

### Deployment notes

- This release provides source archives; it does not publish a prebuilt
  container image or hosted service.
- Production Canvas requires a suitable tldraw license key.
- Public deployment requires unique values for `PAPERNOOK_PASSWORD`,
  `SESSION_SECRET`, every profile password, and WebDAV credentials when WebDAV
  is enabled.
- WebDAV is optional and separately authenticated. It exposes
  `data/papers` only.
- For a reproducible install, check out the `v0.1.0` tag before running
  `scripts/install.sh`. The one-line installer on `main` follows current
  development.

[0.3.1]: https://github.com/affromero/papernook/releases/tag/v0.3.1
[0.3.0]: https://github.com/affromero/papernook/releases/tag/v0.3.0
[0.2.0]: https://github.com/affromero/papernook/releases/tag/v0.2.0
[0.1.0]: https://github.com/affromero/papernook/releases/tag/v0.1.0
